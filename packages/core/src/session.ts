// DOM-free viewing session: the selected preset, archives, textures, model and animations.
// The UI (extension, web page, another app) subscribes to events and draws the result.
import { tr } from './i18n';
import { baseName, extOf, toArrayBuffer } from './binary';
import { analyzeNormalMap, normalCandidates, type NormalPacking } from './normals';
import { composeSurface, surfaceCandidates, surfaceMaps } from './surface';
import { openFolder, openFolderAsync } from './archives/folder';
import type { AfterLoadContext, EngineMaps, FormatPlugin, GamePreset, LoadContext } from './plugin';
import type { Registry } from './registry';
import { TextureLibrary, type TextureSource } from './textures';
import { MotionOnlyError, type Archive, type ArchiveEntry, type BlobFile, type DecodedImage, type Mesh, type Model, type Motion, type VFile } from './types';

export interface SessionEvents {
  status: { text: string; error: boolean };
  preset: GamePreset;
  /** keepView: the same model with other Model.options, do not reset the camera. */
  model: { model: Model; main: VFile; format: FormatPlugin; keepView?: boolean };
  motions: Motion[];
  archives: Archive[];
  /** The set of available textures changed: textures should be applied again. */
  textures: void;
  /** Long operation: text and, if known, how much of how much is done; null means finished. */
  progress: { text: string; done?: number; total?: number } | null;
}
type Listener<T> = (payload: T) => void;

export interface TextureResult {
  meshIndex: number;
  image: DecodedImage | null;
  /** Label for the mesh list: "512×512", "no file", "error: …". */
  label: string;
  ok: boolean;
  /** Path of the found file (to look for a normal map next to it). */
  source?: string;
}

export interface SurfaceResult {
  meshIndex: number;
  /** Combined map: R = AO, G = roughness, B = metalness, A = specular. */
  image: DecodedImage | null;
  label: string;
  ok: boolean;
}

export interface NormalResult {
  meshIndex: number;
  image: DecodedImage | null;
  packing: NormalPacking;
  label: string;
  ok: boolean;
}

export interface ArchiveItem { archive: Archive; entry: ArchiveEntry }

const MAX_SAME_DIR_MOTIONS = 80;
/** How much a compressed container (.zip/.7z of a game) may unpack into memory for its nested archives and images. */
const UNPACK_BUDGET = 1.5 * 2 ** 30;

export class ViewerSession {
  readonly archives: Archive[] = [];
  /** Archive companion files selected earlier (XR_3DA.exe = SoC archive key, .dir for IMG): passed to archives when they are opened. */
  readonly companions: BlobFile[] = [];
  readonly textures: TextureLibrary;
  preset: GamePreset;
  model: Model | null = null;
  format: FormatPlugin | null = null;
  main: VFile | null = null;
  readonly motions: Motion[] = [];
  /** Last failed load (for the "Copy diagnostics" button). */
  lastFailure: { file: VFile; format: string; error: string } | null = null;
  private readonly overrides = new Map<number, TextureSource>();
  /** Engine maps (resolveMaps) by mesh texture name. */
  private readonly mapsCache = new Map<string, Promise<EngineMaps | null>>();
  private engineMaps(mesh: Mesh): Promise<EngineMaps | null> {
    const fmt = this.format, model = this.model;
    if (!fmt?.resolveMaps || !model) return Promise.resolve(null);
    const key = `${mesh.texture}|${mesh.shader ?? ''}`;
    let p = this.mapsCache.get(key);
    if (!p) { p = fmt.resolveMaps(mesh, model, this.textures).catch((e) => { console.warn(e); return null; }); this.mapsCache.set(key, p); }
    return p;
  }
  private readonly listeners = new Map<keyof SessionEvents, Set<Listener<never>>>();

  constructor(readonly registry: Registry, presetId?: string | null) {
    if (!registry.games.length) throw new Error('gmv: в реестре нет ни одного пресета');
    this.preset = (presetId && registry.game(presetId)) || registry.games[0]!;
    this.textures = new TextureLibrary(registry, this.archives);
  }

  // ---------- events ----------
  on<K extends keyof SessionEvents>(type: K, fn: Listener<SessionEvents[K]>): () => void {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(fn as Listener<never>);
    return () => set!.delete(fn as Listener<never>);
  }
  private emit<K extends keyof SessionEvents>(type: K, payload: SessionEvents[K]): void {
    for (const fn of this.listeners.get(type) ?? []) (fn as Listener<SessionEvents[K]>)(payload);
  }
  private status(text: string, error = false): void { this.emit('status', { text, error }); }
  /** Report progress of a long operation (for the progress bar); without arguments the operation is finished. */
  private progress(text?: string, done?: number, total?: number): void { this.emit('progress', text === undefined ? null : { text, done, total }); }
  /** Let the browser repaint the progress bar before a heavy synchronous step. */
  private yieldUI(): Promise<void> { return new Promise((r) => setTimeout(r, 0)); }

  // ---------- preset ----------
  setPreset(id: string): GamePreset {
    const p = this.registry.game(id) ?? this.registry.games[0]!;
    this.preset = p;
    this.emit('preset', p);
    return p;
  }
  get modelExtensions(): string[] { return this.registry.presetExtensions(this.preset); }
  get motionExtensions(): string[] {
    const m = this.registry.presetMotionExtensions(this.preset);
    return this.preset.ui?.motionAny ? [...new Set([...m, ...this.modelExtensions])] : m;
  }

  // ---------- receiving files ----------
  /** Sort a set of files into archives, texture dictionaries, images, animations and the model. */
  async addFiles(input: Iterable<BlobFile>): Promise<void> {
    const files = Array.from(input), reg = this.registry;
    const motionExts = this.registry.motionOnlyExtensions;
    const arc = files.filter((f) => reg.isArchive(f.name));
    const dict = files.filter((f) => !reg.isArchive(f.name) && reg.dictionaryFor(f.name));
    const img = files.filter((f) => !reg.isArchive(f.name) && reg.isImage(f.name));
    const mot = files.filter((f) => motionExts.includes(extOf(f.name)));
    const rest = files.filter((f) => !arc.includes(f) && !dict.includes(f) && !img.includes(f) && !mot.includes(f));
    if (arc.length) await this.addArchives(arc);
    for (const f of dict) await this.addTextureDictionary(f);
    if (img.length) this.addTextures(img);
    if (rest.length) await this.loadModel(rest);
    for (const f of mot) await this.loadMotions(f);
  }

  /**
   * Open archives. A file that cannot be read (not an archive, for example the encrypted F.E.A.R. Online a3.Arch01, or damaged)
   * is skipped and the rest are opened;
   * the status line tells how many were opened and what was skipped.
   */
  async addArchives(files: readonly BlobFile[]): Promise<void> {
    const skipped: string[] = [];
    let opened = 0;
    // companions (SoC XR_3DA.exe, .dir) are remembered: they can be selected separately from archives (they live in another folder)
    const isCompanion = (f: BlobFile) => this.registry.archives.some((a) => a.companionExtensions?.includes(extOf(f.name)) || a.companionNames?.test(baseName(f.name)));
    for (const f of files) if (isCompanion(f) && !this.companions.some((c) => c.name === f.name && c.size === f.size)) this.companions.push(f);
    const all = [...files, ...this.companions.filter((c) => !files.includes(c))];
    // a companion that is also a primary archive by extension and signature (XR_3DA.exe vs an Inno Setup installer) is tried;
    // the others (setup-1.bin next to an installer, .dir of IMG) are not opened on their own
    const companionOnly = new Set<BlobFile>();
    for (const f of files) {
      if (!isCompanion(f)) continue;
      const cands = this.registry.archives.filter((a) => a.extensions.includes(extOf(f.name)));
      const head = cands.some((a) => a.sniff) ? new Uint8Array(await f.slice(0, 64).arrayBuffer()) : null;
      if (!cands.some((a) => !a.sniff || a.sniff(head!, f.name) > 0)) companionOnly.add(f);
    }
    const companionsStatus = () => this.status(tr('session.companions', { list: files.map((f) => f.name).join(', ') }));
    if (files.every((f) => companionOnly.has(f))) { companionsStatus(); return; }
    try {
      for (const [i, f] of files.entries()) {
        if (companionOnly.has(f)) continue;
        try {
          const plugin = await this.registry.archiveFor(f);
          if (!plugin) continue; // a companion (.dir) or an unknown format
          this.status(tr('session.readingArchive', { name: f.name }));
          this.progress(tr('session.readingArchive', { name: f.name }), i, files.length);
          await this.yieldUI();
          const a = await plugin.open(f, all);
          if (a) {
            this.archives.push(a); opened++;
            // a disc image: the game's own archives inside open like in a game folder
            if (this.registry.isContainerPlugin(plugin, f.name)) await this.openFolderArchives(a);
          }
        } catch (e) {
          console.error(e);
          skipped.push(`${f.name}: ${errMsg(e)}`);
        }
      }
    } finally { this.progress(); }
    if (!opened && !skipped.length && files.every(isCompanion)) { companionsStatus(); return; }
    if (skipped.length) {
      this.archivesChanged(tr('session.archivesSkipped', { n: this.archives.length, k: skipped.length, list: skipped.slice(0, 3).join('; ') + (skipped.length > 3 ? '…' : '') }));
      if (!opened) this.status(tr('session.archiveError', { error: skipped.slice(0, 3).join('; ') }), true);
    } else this.archivesChanged(tr('session.archives', { n: this.archives.length }));
  }

  /** "Game folder" with a progress bar: the index is built in chunks so the UI does not freeze (hundreds of thousands of files). */
  async addFolderAsync(files: readonly BlobFile[]): Promise<Archive> {
    try {
      const a = await openFolderAsync(files, (done, total) => this.progress(tr('session.indexing', { n: total }), done, total));
      this.archives.push(a);
      this.progress(tr('session.folderTextures'));
      await this.yieldUI();
      this.archivesChanged(tr('session.folder', { name: a.name, n: a.entries.length }));
      return a;
    } finally { this.progress(); }
  }

  /** "Game folder": indexes files without reading them. */
  addFolder(files: readonly BlobFile[]): Archive {
    const a = openFolder(files);
    this.archives.push(a);
    this.archivesChanged(tr('session.folder', { name: a.name, n: a.entries.length }));
    return a;
  }

  /**
   * Archives inside the "Game folder" that the engine asks to open right away (ArchivePlugin.openFromFolder): F.E.A.R. Online *.arch01.
   * Returns the number of opened archives.
   */
  async openFolderArchives(folder: Archive): Promise<number> {
    // nested containers (an .iso in a .7z, a .zip of the game in a folder) open like game archives
    const budget = { left: UNPACK_BUDGET };
    // only inside images and archives: a game folder with stray .zip/.iso next to it is not unpacked
    const isCont = (name: string) => folder.kind !== 'folder' && this.registry.archives.some((a) => this.registry.isContainerPlugin(a, name) && a.extensions.includes(extOf(name)) && (!a.nested || a.nested.test(baseName(name))));
    const exts = new Set(this.registry.archives.filter((a) => a.openFromFolder || (a.container && folder.kind !== 'folder')).flatMap((a) => a.extensions));
    // an extension that only nested containers use (.exe of installers): the name decides before the file is unpacked
    const wanted = (path: string) => this.registry.archives.some((a) => a.extensions.includes(extOf(path)) && (a.openFromFolder || (a.container && folder.kind !== 'folder' && (!a.nested || a.nested.test(baseName(path))))));
    // companion files (.dat for Far Cry 2 .fat) are passed along with archives and are not opened on their own
    const companions = new Set(this.registry.archives.filter((a) => a.openFromFolder).flatMap((a) => a.companionExtensions ?? []));
    const companionNames = this.registry.archives.filter((a) => a.openFromFolder && a.companionNames).map((a) => a.companionNames!);
    const files: BlobFile[] = [], extra: BlobFile[] = [];
    this.progress(tr('session.findArchives'));
    for (const e of folder.entries) {
      if ((companions.has(extOf(e.path)) && !exts.has(extOf(e.path))) || companionNames.some((r) => r.test(baseName(e.path)))) { const f = await this.entryBlob(folder, e, budget); if (f) extra.push(f); continue; }
      if (!exts.has(extOf(e.path)) || !wanted(e.path)) continue;
      const f = await this.entryBlob(folder, e, budget);
      // another engine's archives may have the same extension (X-Ray .db): leave them alone
      const plugin = f ? await this.registry.archiveFor(f) : null;
      if (!f || !plugin) continue;
      const nested = isCont(f.name);
      if (!plugin.openFromFolder && !nested) continue;
      // files with the same extension that are not archives (F.E.A.R. Online: encrypted a3.Arch01…) are skipped
      const head = new Uint8Array(await f.slice(0, 64).arrayBuffer());
      if (plugin.sniff && !plugin.sniff(head, f.name)) continue;
      if (!nested && typeof plugin.openFromFolder === 'function' && !plugin.openFromFolder(head, f.name)) continue;
      files.push(f);
    }
    this.progress();
    if (!files.length) return 0;
    const before = this.archives.length;
    await this.addArchives([...files, ...extra]);
    return this.archives.length - before;
  }

  /**
   * Close everything opened so far — archives, game folders, remembered companion files (XR_3DA.exe, .dir), loose textures
   * and texture dictionaries — so the resources of one game do not mix with the next. The shown model and its motions
   * stay; the "archives" and "textures" events fire as usual.
   */
  clearResources(): void {
    this.archives.length = 0;
    this.companions.length = 0;
    this.textures.clear();
    this.overrides.clear();
    this.mapsCache.clear();
    this.archivesChanged(tr('session.cleared'));
  }

  /**
   * A file of an archive as a Blob: a slice of the source (folders, disc images) or, for compressed archives, the unpacked
   * bytes in memory — within the budget of one opening (UNPACK_BUDGET), the rest is skipped.
   */
  private async entryBlob(folder: Archive, e: ArchiveEntry, budget: { left: number }): Promise<BlobFile | null> {
    const b = folder.blobOf?.(e);
    if (b) return b;
    if ((e.size ?? 0) > budget.left) return null;
    try {
      const u = await folder.read(e);
      budget.left -= u.length;
      const f = new File([u as Uint8Array<ArrayBuffer>], baseName(e.path));
      Object.defineProperty(f, 'webkitRelativePath', { value: e.path });
      return f;
    } catch { return null; }
  }

  private archivesChanged(msg: string): void {
    this.textures.invalidate();
    this.status(msg);
    this.emit('archives', this.archives);
    this.emit('textures', undefined);
  }

  addTextures(files: readonly BlobFile[]): void {
    this.textures.addFiles(files.filter((f) => this.registry.isImage(f.name)));
    this.emit('textures', undefined);
  }

  async addTextureDictionary(file: VFile | BlobFile): Promise<void> {
    const plugin = this.registry.dictionaryFor(file.name);
    if (!plugin) return;
    try {
      const { textures, errors } = await plugin.parse(await file.arrayBuffer());
      for (const t of textures) this.textures.addDecoded(t.name, t, plugin.id);
      this.status(
        tr('session.dict', { id: plugin.id.toUpperCase(), name: file.name, n: textures.length }) + (errors.length ? tr('session.dictErrors', { n: errors.length, first: errors[0]! }) : ''),
        errors.length > 0 && !textures.length,
      );
      this.emit('textures', undefined);
    } catch (e) {
      console.error(e);
      this.status(tr('session.dictError', { id: plugin.id.toUpperCase(), error: errMsg(e) }), true);
    }
  }

  // ---------- model ----------
  /** Pick the main file (format detection) and load the model. */
  /** Files and choices of the last load, for setModelOption. */
  private lastLoad: { files: ReadonlyArray<VFile | BlobFile>; options: Record<string, string> } | null = null;

  /** Change a model choice (Model.options) and rebuild it from the same files. */
  async setModelOption(id: string, value: string): Promise<Model | null> {
    if (!this.lastLoad || !this.main) return null;
    const options = { ...this.lastLoad.options, [id]: value };
    return this.loadModel([this.main, ...this.lastLoad.files.filter((f) => f !== this.main)], options, true);
  }

  async loadModel(files: ReadonlyArray<VFile | BlobFile>, options: Record<string, string> = {}, keepView = false): Promise<Model | null> {
    let main: VFile | null = null, format: FormatPlugin | null = null, fallback: { file: VFile; format: FormatPlugin } | null = null;
    for (const f of files) {
      const d = await this.registry.detect(f, this.preset.formats);
      if (!d) continue;
      if (this.preset.formats.includes(d.format.id)) { main = f; format = d.format; break; }
      if (!fallback) fallback = { file: f, format: d.format };
    }
    if (!main && fallback) {
      main = fallback.file; format = fallback.format;
      const p = this.registry.presetForFormat(format.id, main.name);
      if (p) this.setPreset(p.id);
    }
    if (!main || !format) { this.status(tr('session.noModel'), true); return null; }
    this.status(tr('session.loading'));
    this.progress(tr('session.loadingName', { name: main.name }));
    await this.yieldUI();
    try {
      let model: Model;
      try { model = await format.load(main, this.loadContext(files, main, options)); }
      catch (e) {
        if (!(e instanceof MotionOnlyError)) throw e;
        // an animation file: added to the current model when it fits, otherwise shown on the model the format suggests
        if (this.model?.loadMotions && this.main !== main) {
          if (!e.fallback) { await this.loadMotions(main); return this.model; }
          try {
            const list = await this.model.loadMotions(main);
            this.motions.push(...list.map((m) => ({ ...m, source: main!.name })));
            this.emit('motions', this.motions);
            this.status(tr('session.motionsAdded', { n: list.length, name: main.name }));
            return this.model;
          } catch { /* does not fit: try the fallback model */ }
        }
        const alt = e.fallback ? await e.fallback(options) : null;
        if (!alt) throw e;
        model = alt;
      }
      this.lastLoad = { files, options };
      model.normalY ??= this.registry.engine(format.engine)?.normalY ?? 'dx';
      this.model = model; this.format = format; this.main = main; this.lastFailure = null;
      this.overrides.clear();
      this.mapsCache.clear();
      this.motions.length = 0;
      this.motions.push(...model.motions.map((m) => ({ ...m, source: m.source ?? 'model' })));
      this.emit('model', { model, main, format, keepView });
      if (format.afterLoad) await format.afterLoad(this.afterLoadContext(main, model));
      this.emit('motions', this.motions);
      this.status(tr('session.loaded', { name: main.name }));
      return model;
    } catch (e) {
      console.error(e);
      this.lastFailure = { file: main, format: format.id, error: errMsg(e) };
      this.status(tr('session.error', { error: errMsg(e) }), true);
      return null;
    } finally { this.progress(); }
  }

  private loadContext(files: ReadonlyArray<VFile | BlobFile>, main: VFile, options: Record<string, string> = {}): LoadContext {
    const archives = this.archives;
    return {
      files,
      archives,
      options,
      async sibling(name) {
        const lower = name.toLowerCase();
        const f = files.find((x) => x.name.toLowerCase() === lower);
        if (f) return f.arrayBuffer();
        if (main.path) {
          const dir = main.path.replace(/[^/]*$/, '');
          for (const a of archives) { const e = a.lookup(dir + lower); if (e) return toArrayBuffer(await a.read(e)); }
        }
        return null;
      },
      async readPath(path) {
        for (const a of archives) { const e = a.lookup(path); if (e) return a.read(e); }
        return null;
      },
    };
  }

  private afterLoadContext(main: VFile, model: Model): AfterLoadContext {
    return {
      main,
      model,
      textures: this.textures,
      addMotions: (list, source) => { this.motions.push(...list.map((m) => ({ ...m, source }))); },
      addTextureDictionary: (file) => this.addTextureDictionary(file),
    };
  }

  /** Add external animations to the loaded model. */
  async loadMotions(file: VFile | BlobFile): Promise<Motion[]> {
    if (!this.model?.loadMotions) {
      this.status(tr('session.noMotionModel'), true);
      return [];
    }
    try {
      const list = await this.model.loadMotions(file);
      this.motions.push(...list.map((m) => ({ ...m, source: file.name })));
      this.emit('motions', this.motions);
      this.status(tr('session.motionsAdded', { n: list.length, name: file.name }));
      return list;
    } catch (e) {
      console.error(e);
      this.status(tr('session.motionError', { error: errMsg(e) }), true);
      return [];
    }
  }

  // ---------- textures ----------
  setTextureOverride(meshIndex: number, file: VFile | BlobFile): void { this.overrides.set(meshIndex, file); }

  /** Find and decode a mesh texture. */
  /** Mesh texture file (the same lookup as resolveTexture): for exporting the source bytes, for example DDS. */
  async textureSource(i: number): Promise<TextureSource | null> {
    const model = this.model, mesh = model?.meshes[i];
    if (!model || !mesh) return null;
    return this.findTextureSource(model, mesh, i);
  }

  private async findTextureSource(model: Model, mesh: Mesh, i: number): Promise<TextureSource | null> {
    let src: TextureSource | null = this.overrides.get(i) ?? null;
    if (!src && mesh.image) src = { name: 'embedded', decoded: mesh.image, arrayBuffer: async () => new ArrayBuffer(0) };
    if (!src) src = this.textures.find(mesh.texture);
    if (!src && this.format?.resolveTexture) {
      try { src = await this.format.resolveTexture(mesh, model, this.textures); } catch (e) { console.warn(e); }
    }
    // shared engine material files (.mtr, .mat): for models of any format
    for (const r of this.registry.materials) {
      if (src) break;
      try { src = await r.resolve(mesh, this.textures); } catch (e) { console.warn(e); }
    }
    if (!src && mesh.texture) src = this.sameFolderTexture(mesh.texture);
    return src;
  }

  async resolveTexture(i: number): Promise<TextureResult> {
    const model = this.model, mesh = model?.meshes[i];
    if (!model || !mesh) return { meshIndex: i, image: null, label: '', ok: false };
    const src = await this.findTextureSource(model, mesh, i);
    if (!src) return { meshIndex: i, image: null, label: mesh.texture ? tr('tex.noFile') : '', ok: false };
    try {
      const image = await this.textures.decode(src);
      return { meshIndex: i, image, label: `${image.width}×${image.height}`, ok: true, source: src.path ?? src.name };
    } catch (e) {
      return { meshIndex: i, image: null, label: tr('tex.error', { error: errMsg(e) }), ok: false };
    }
  }

  /**
   * Mesh normal map: embedded → named by the model/material → derived from the diffuse name (_co→_nohq, __d→__n_d, _diff→_normal, _d→_n…).
   * A found image is checked for looking like a normal map and for its packing (RGB, RG/BC5, AG/DXT5nm).
   */
  async resolveNormal(i: number, diffuse?: string): Promise<NormalResult> {
    const mesh = this.model?.meshes[i], none: NormalResult = { meshIndex: i, image: null, packing: 'rgb', label: '', ok: false };
    if (!mesh) return none;
    const em = (await this.engineMaps(mesh))?.normal;
    if (em) return { meshIndex: i, image: em.image, packing: em.packing ?? 'rgb', label: em.label ?? `N ${em.image.width}×${em.image.height}`, ok: true };
    // explicitly given ones (embedded, from the material) are accepted without the "looks like" check; ones found by name are checked
    const tried: Array<[() => TextureSource | null, boolean]> = [];
    if (mesh.normalImage) tried.push([() => ({ name: 'embedded', decoded: mesh.normalImage, arrayBuffer: async () => new ArrayBuffer(0) }), true]);
    if (mesh.normalMap) tried.push([() => this.textures.find(mesh.normalMap), true]);
    for (const base of [diffuse, mesh.texture]) for (const c of normalCandidates(base ?? '')) tried.push([() => this.textures.find(c), false]);
    const seen = new Set<string>();
    for (const [get, explicit] of tried) {
      const src = get();
      if (!src) continue;
      const key = src.path ?? src.name;
      if (seen.has(key)) continue;
      seen.add(key);
      try {
        const image = await this.textures.decode(src);
        const a = analyzeNormalMap(image);
        if (!a.normal && !explicit) continue; // the name matched something else
        return { meshIndex: i, image, packing: a.packing, label: `N ${image.width}×${image.height}${a.packing !== 'rgb' ? ' ' + a.packing.toUpperCase() : ''}`, ok: true };
      } catch { /* broken file: try the next one */ }
    }
    return mesh.normalMap ? { ...none, label: tr('tex.normalNoFile') } : none;
  }

  /**
   * Mesh PBR surface: from the material (mesh.surface) or packed maps derived from the diffuse name (_orm, _rma, _smdi…).
   * Maps are combined into one texture (composeSurface); with no maps but with multipliers, a 1×1 texture.
   */
  async resolveSurface(i: number, diffuse?: string): Promise<SurfaceResult> {
    const mesh = this.model?.meshes[i], none: SurfaceResult = { meshIndex: i, image: null, label: '', ok: false };
    if (!mesh) return none;
    const es = (await this.engineMaps(mesh))?.surface;
    if (es) return { meshIndex: i, image: es.image, label: es.label ?? 'PBR', ok: true };
    const variants = [...(mesh.surface ? [mesh.surface] : []), ...surfaceCandidates(diffuse ?? '').concat(diffuse !== mesh.texture ? surfaceCandidates(mesh.texture) : [])];
    for (const [k, s] of variants.entries()) {
      const explicit = k === 0 && !!mesh.surface;
      const images = new Map<string, DecodedImage>();
      for (const map of surfaceMaps(s)) {
        const src = this.textures.find(map);
        if (!src) continue;
        try { images.set(map, await this.textures.decode(src)); } catch { /* broken map: go without it */ }
      }
      const factors = s.roughnessFactor !== undefined || s.metallicFactor !== undefined || s.specularFactor !== undefined;
      if (!images.size && !(explicit && factors)) continue;
      const image = composeSurface(s, images);
      const parts = [s.metallic && 'M', (s.roughness || s.gloss) && 'R', s.ao && 'AO', s.specular && 'S'].filter(Boolean).join('·');
      return { meshIndex: i, image, label: `PBR${parts ? ' ' + parts : ''}${images.size ? '' : tr('tex.pbrFactors')}`, ok: true };
    }
    return none;
  }

  /**
   * Last resort: an image in the model folder. Its name matches the material, or "skin.*" (Quake II rerelease: md5/skin.png),
   * or it is the only image in the folder (excluding *_glow/_n/_s/_normal/_spec maps).
   */
  private sameFolderTexture(texture: string): TextureSource | null {
    const main = this.main;
    if (!main?.archive || !main.path) return null;
    const dir = main.path.replace(/[^/]*$/, ''), want = baseName(texture).toLowerCase().replace(/\.[^.]+$/, '');
    const imgs = main.archive.entries.filter((e) => e.path.startsWith(dir) && !e.path.slice(dir.length).includes('/') && this.registry.isImage(e.path)
      && !/_(glow|n|s|normal|spec|local|bump|gloss|h)\.[^.]+$/.test(e.path));
    const stem = (p: string) => baseName(p).replace(/\.[^.]+$/, '');
    const pick = imgs.find((e) => stem(e.path) === want) ?? imgs.find((e) => stem(e.path) === 'skin') ?? (imgs.length === 1 ? imgs[0] : undefined);
    return pick ? main.archive.fileOf(pick) : null;
  }

  // ---------- archive contents ----------
  /** Models and animations of the current preset in all archives. */
  archiveModels(filter = '', limit = 400): { items: ArchiveItem[]; total: number } {
    const exts = [...this.modelExtensions, ...this.motionExtensions].map((x) => '.' + x), q = filter.trim().toLowerCase();
    const items: ArchiveItem[] = [];
    let total = 0;
    for (const archive of this.archives)
      for (const entry of archive.entries) {
        if (!exts.some((x) => entry.path.endsWith(x)) && !this.registry.isPathModel(entry.path, this.preset.formats)) continue;
        total++;
        if (items.length >= limit || (q && !entry.path.includes(q))) continue;
        items.push({ archive, entry });
      }
    return { items, total };
  }

  /**
   * All files of all archives — the "All files" mode (a disc image / installer explorer). The archives opened from inside a
   * container are listed too; filter is a substring of the path (lower case).
   */
  allEntries(filter = '', limit = 2000): { items: ArchiveItem[]; total: number; bytes: number } {
    const q = filter.trim().toLowerCase(), items: ArchiveItem[] = [];
    let total = 0, bytes = 0;
    for (const archive of this.archives)
      for (const entry of archive.entries) {
        if (q && !entry.path.includes(q)) continue;
        total++; bytes += entry.size ?? 0;
        if (items.length < limit) items.push({ archive, entry });
      }
    return { items, total, bytes };
  }
  /** Whether the entry opens as a model / animation of the current preset (otherwise the explorer offers only extraction). */
  isModelEntry(item: ArchiveItem): boolean {
    const p = item.entry.path;
    return [...this.modelExtensions, ...this.motionExtensions].some((x) => p.endsWith('.' + x)) || this.registry.isPathModel(p, this.preset.formats);
  }
  /** Bytes of an entry for extraction. */
  readEntry(item: ArchiveItem): Promise<Uint8Array> { return item.archive.read(item.entry); }

  /** Open an archive entry: add an animation, load a model. */
  async openEntry(item: ArchiveItem): Promise<void> {
    const f = item.archive.fileOf(item.entry), ext = extOf(item.entry.path);
    if (this.registry.presetMotionExtensions(this.preset).includes(ext) && !this.modelExtensions.includes(ext)) await this.loadMotions(f);
    else await this.loadModel([f]);
  }
}

export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Animations from the same archive folder as the model (Doom 3: *.md5anim next to *.md5mesh). */
export async function loadSameDirMotions(ctx: AfterLoadContext, ext: string): Promise<number> {
  const { main, model } = ctx;
  if (!main.archive || !main.path || !model.loadMotions) return 0;
  const dir = main.path.replace(/[^/]*$/, '');
  let n = 0;
  for (const e of main.archive.entries) {
    if (n >= MAX_SAME_DIR_MOTIONS) break;
    if (!e.path.startsWith(dir) || !e.path.endsWith('.' + ext) || e.path.slice(dir.length).includes('/')) continue;
    try {
      const f = main.archive.fileOf(e);
      ctx.addMotions(await model.loadMotions(f), f.name);
      n++;
    } catch (err) { console.warn(err); }
  }
  return n;
}
