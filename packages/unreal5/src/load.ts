// Opening .uasset packages of a UE5 game from its IoStore containers (the "Game folder" with Paks): StaticMesh with the
// base color textures of its material instances (looked up across all containers), Texture2D as a flat image.
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, DecodedImage, Mesh, Model, VFile } from '@gmvjs/core/types';
import { ioArchiveInfo, packageNameOf, type IoEntry } from './archive';
import { lodMeshes, pickBaseColor, pickNormal, staticMeshModel, textureParams, type SectionMaterial } from './model';
import { gridOf, loadMap, type MapSource, type TerrainColor } from './map';
import { StalkerWorld, type WorldSource } from './world';
import { PropsReader, Reader, type ObjRef, type Props, type SoftRef } from './props';
import type { Schema } from './schema';
import { readStaticMesh } from './staticmesh';
import { decodeTexture, decodeTextureRegion, readTexture2D, type BulkReader } from './texture';
import { indexType, parseZenPackage, resolveImport, resolveIndex, ScriptObjects, type ZenExport, type ZenPackage } from './zen';

export class UeLoadError extends Error {}
const fail = (what: string): never => { throw new UeLoadError(what); };

const STALKER2_TERRAIN_COLOR = '/Game/_Stalker_2/Materials/Material_Terrain/Textures/HLOD/T_lv_ter_hlod_Diffuse';

/** Largest side of decoded textures: single assets and levels (many textures at once). */
const TEXTURE_SIZE = 2048, MAP_TEXTURE_SIZE = 512;

interface Found { archive: Archive; entry: IoEntry }
const NULL_OBJECT = 0xffffffffffffffffn;

/** Texture with transparent texels (foliage cards): drawn with alpha test. */
function hasCutout(img: DecodedImage): boolean {
  const a = img.rgba;
  if (!a) return false;
  let n = 0;
  for (let i = 3; i < a.length; i += 4 * 7) if (a[i]! < 128 && ++n > 8) return true;
  return false;
}

/** A saved value over its archetype's: structs merge member by member (unsaved members keep the archetype's). */
function mergeValue(base: unknown, v: Props[string]): Props[string] {
  const plain = (x: unknown): x is Props => !!x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Map) && !(x instanceof Uint8Array) && !('ref' in x) && !('soft' in x);
  if (!plain(base) || !plain(v)) return v;
  const out: Props = { ...base };
  for (const [k, x] of Object.entries(v)) out[k] = mergeValue(base[k], x);
  return out;
}

/** A World Partition streaming grid: cells `<Grid>_L0_X<i>Y<j>` of CellSize from Origin. */
export interface StreamingGrid { name: string; origin: number[]; cellSize: number }
const GRIDS = new WeakMap<Archive, Map<string, Promise<StreamingGrid[]>>>();

/** Packages of the opened game: lookup across containers, script objects, schema. */
export class UeGame implements MapSource, WorldSource {
  private readonly so: ScriptObjects;
  readonly props: PropsReader;
  constructor(private readonly archives: readonly Archive[], so: ScriptObjects, schema: Schema) {
    this.so = so;
    this.props = new PropsReader(schema);
  }

  static async open(archives: readonly Archive[], schema: () => Promise<Schema>): Promise<UeGame> {
    const io = archives.filter((a) => ioArchiveInfo(a));
    const global = io.find((a) => ioArchiveInfo(a)!.scriptObjects >= 0);
    if (!global) fail('Нет global.utoc: откройте папку игры (или Content/Paks) целиком');
    const gi = ioArchiveInfo(global)!;
    let so = SO.get(global!);
    if (!so) { so = new ScriptObjects(await gi.reader.read(gi.scriptObjects)); SO.set(global!, so); }
    return new UeGame(io, so, await schema());
  }

  className(e: ZenExport): string | null { return this.so.name(e.classIndex); }

  find(name: string): Found | null {
    for (const a of this.archives) { const e = a.lookup(name) as IoEntry | null; if (e) return { archive: a, entry: e }; }
    return null;
  }

  async package(name: string): Promise<{ pkg: ZenPackage; bulk: BulkReader } | null> {
    const f = this.find(name);
    return f ? this.open(f.archive, f.entry, name) : null;
  }

  async open(archive: Archive, entry: IoEntry, name: string): Promise<{ pkg: ZenPackage; bulk: BulkReader }> {
    const pkg = parseZenPackage(await archive.read(entry));
    const pkgName = packageNameOf(entry.path) ?? name;
    const bulk: BulkReader = async (file, offset, size) => {
      const f = this.find(`${pkgName}.${file}`) ?? fail(`нет ${pkgName}.${file}`);
      return ioArchiveInfo(f.archive)!.reader.readRange(f.entry.chunk, offset, size);
    };
    return { pkg, bulk };
  }

  readProps(pkg: ZenPackage, e: ZenExport): { props: Props; r: Reader } {
    const cls = this.className(e) ?? fail(`класс экспорта ${e.name} не встроенный (Blueprint) — пока не поддерживается`);
    const r = new Reader(pkg.bytes, e.offset, e.offset + e.size, pkg.names);
    return { props: this.props.read(r, cls), r };
  }

  /** Package and object a reference points to: /Game/…/MI_Rock (export hash for imports). */
  refTarget(pkg: ZenPackage, ref: ObjRef | null | undefined): { package: string; hash?: bigint; export?: number } | null {
    if (!ref || !ref.ref) return null;
    if (ref.ref > 0) return { package: pkg.name, export: ref.ref - 1 };
    const t = resolveImport(pkg, -ref.ref - 1, this.so);
    return t && 'package' in t ? { package: t.package, hash: t.hash } : null;
  }

  /** The export a reference names in its package: by public hash, else the asset with the package's short name. */
  pickExport(pkg: ZenPackage, hash?: bigint, index?: number): ZenExport | null {
    if (index !== undefined) return pkg.exports[index] ?? null;
    const short = pkg.name.split('/').pop();
    return (hash !== undefined ? pkg.exports.find((e) => e.publicHash === hash) : undefined) ?? pkg.exports.find((e) => e.name === short) ?? pkg.exports[0] ?? null;
  }

  private readonly textures = new Map<string, Promise<DecodedImage | null>>();
  private readonly meshes = new Map<string, Promise<Mesh[] | null>>();

  /** Decoded texture (cached by package and size). */
  texture(name: string, hash?: bigint, size = TEXTURE_SIZE): Promise<DecodedImage | null> {
    const key = `${name}@${size}`;
    let t = this.textures.get(key);
    if (!t) { t = this.decodeTexture(name, hash, size); this.textures.set(key, t); }
    return t;
  }

  private async decodeTexture(name: string, hash: bigint | undefined, size: number): Promise<DecodedImage | null> {
    const p = await this.package(name);
    if (!p) return null;
    const e = this.pickExport(p.pkg, hash);
    if (!e || this.className(e) !== 'Texture2D') return null;
    const { r } = this.readProps(p.pkg, e);
    const t = readTexture2D(r, p.pkg);
    return t ? decodeTexture(t, p.bulk, size) : null;
  }

  /** Bulk readers of packages opened by the caller (textures that are exports of a level). */
  readonly bulkOf = new WeakMap<ZenPackage, BulkReader>();

  /** Properties of an export (null when unreadable). */
  exportProps(pkg: ZenPackage, index: number): Props | null {
    try { return this.readProps(pkg, pkg.exports[index]!).props; } catch { return null; }
  }

  /** Bulk data of a package opened for a level. */
  readBulk(pkg: ZenPackage, offset: number, size: number): Promise<Uint8Array> {
    const b = this.bulkOf.get(pkg) ?? fail('нет bulk-данных уровня');
    return b('ubulk', offset, size);
  }

  /** Texture by reference: an export of `pkg` (decoded with its bulk data) or an imported package. */
  async textureRef(pkg: ZenPackage, ref: ObjRef | null | undefined, size: number): Promise<DecodedImage | null> {
    const t = this.refTarget(pkg, ref);
    if (!t) return null;
    if (t.export === undefined) return this.texture(t.package, t.hash, size);
    const e = pkg.exports[t.export]!, bulk = this.bulkOf.get(pkg);
    if (this.className(e) !== 'Texture2D' || !bulk) return null;
    const tex = readTexture2D(this.readProps(pkg, e).r, pkg);
    return tex ? decodeTexture(tex, bulk, size) : null;
  }

  /** S.T.A.L.K.E.R. 2: the colour map of the whole landscape (terrain HLOD diffuse, 8192² over 8128 quads). */
  async terrainColor(): Promise<TerrainColor | null> {
    const p = await this.package(STALKER2_TERRAIN_COLOR).catch(() => null);
    const e = p && p.pkg.exports.find((x) => this.className(x) === 'Texture2D');
    if (!p || !e) return null;
    const tex = readTexture2D(this.readProps(p.pkg, e).r, p.pkg);
    if (!tex) return null;
    return { quads: 8128, region: (rect, size) => decodeTextureRegion(tex, p.bulk, rect, size) };
  }

  /** Streaming grids of the World Partition map a cell belongs to (read once per persistent map). */
  /** Package names (lower case) in the containers whose paths match. */
  packageNames(re: RegExp): string[] {
    const out = new Set<string>();
    for (const a of this.archives) for (const e of a.entries) if (re.test(e.path)) { const n = packageNameOf(e.path); if (n) out.add(n); }
    return [...out];
  }
  adopt(p: { pkg: ZenPackage; bulk: unknown }): void { this.bulkOf.set(p.pkg, p.bulk as BulkReader); }
  exists(name: string): boolean { return !!this.find(name); }
  /** Caches of a long session (a streamed world) are dropped when they grow too big. */
  trimCaches(): void {
    if (this.meshes.size > 2500) this.meshes.clear();
    if (this.textures.size > 1500) this.textures.clear();
    if (this.archetypes.size > 6000) this.archetypes.clear();
    if (this.templatePackages.size > 300) this.templatePackages.clear();
  }

  /** Streaming grids of a persistent World Partition map. */
  gridsOf(map: ZenPackage): StreamingGrid[] {
    const e = map.exports.find((x) => this.className(x) === 'WorldPartitionRuntimeSpatialHash');
    if (!e) return [];
    return ((this.readProps(map, e).props.StreamingGrids as Props[] | undefined) ?? []).map((g) => ({
      name: String(g.GridName ?? ''), origin: (g.Origin as number[] | undefined) ?? [0, 0, 0], cellSize: Number(g.CellSize ?? 0),
    })).filter((g) => g.name && g.cellSize > 0);
  }

  streamingGrids(cell: ZenPackage): Promise<StreamingGrid[]> {
    const level = cell.exports.find((e) => this.className(e) === 'Level');
    const ref = level ? (this.readProps(cell, level).props.WorldPartitionRuntimeCell as SoftRef | undefined) : undefined;
    const persistent = ref?.soft?.split('.')[0];
    if (!persistent) return Promise.resolve([]);
    const key = this.archives[0]!;
    let byMap = GRIDS.get(key);
    if (!byMap) GRIDS.set(key, (byMap = new Map()));
    let grids = byMap.get(persistent);
    if (!grids) {
      grids = (async () => {
        const p = await this.package(persistent);
        return p ? this.gridsOf(p.pkg) : [];
      })().catch(() => []);
      byMap.set(persistent, grids);
    }
    return grids;
  }

  /**
   * The area of a small cell (≤ 127 m: MainGrid, Architecture, Props, TreesEnv) in the other content grids: their level 0
   * cells over it (the near baked foliage cell included, clipped later). Null for big cells.
   */
  async areaCells(cell: ZenPackage, max = 16): Promise<{ cells: Array<{ pkg: ZenPackage; grid: string }>; box: [number, number, number, number] } | null> {
    const m = /_L0_X(-?\d+)Y(-?\d+)$/.exec(cell.name), grid = gridOf(cell.name);
    const grids = await this.streamingGrids(cell);
    const own = grids.find((g) => g.name === grid);
    if (!m || !own || own.cellSize > 12700) return null;
    const x0 = own.origin[0]! + Number(m[1]) * own.cellSize, y0 = own.origin[1]! + Number(m[2]) * own.cellSize;
    const box: [number, number, number, number] = [x0, y0, x0 + own.cellSize, y0 + own.cellSize];
    const dir = cell.name.slice(0, cell.name.lastIndexOf('/') + 1), cells: Array<{ pkg: ZenPackage; grid: string }> = [];
    // actors bigger than a cell sit in higher levels (cells of 2^L × the size): look through all of them
    const content = grids.filter((g) => !/^HLOD|Navigation|RainShadow|Terrain|Landscape|^BakedFoliageGrid$/i.test(g.name));
    for (const g of content) cells.push(...await this.gridCells(dir, g, box, 0, (n) => n !== cell.name, max - cells.length));
    return { cells, box };
  }

  /** Cells of the landscape grid(s) over a world XY box (all levels: proxies crossing a cell border sit in level 1+). */
  async terrainCells(cell: ZenPackage, box: [number, number, number, number], max = 8): Promise<ZenPackage[]> {
    const dir = cell.name.slice(0, cell.name.lastIndexOf('/') + 1), out: ZenPackage[] = [];
    for (const g of (await this.streamingGrids(cell)).filter((x) => /terrain|landscape/i.test(x.name) && !/^HLOD/i.test(x.name))) {
      out.push(...(await this.gridCells(dir, g, box, 0, () => true, max - out.length)).map((c) => c.pkg));
    }
    return out;
  }

  /** Existing cells of a grid over a box, all levels (level L: cells of 2^L × CellSize), parsed, bulk registered. */
  private async gridCells(dir: string, g: StreamingGrid, box: [number, number, number, number], minLevel: number, want: (name: string) => boolean, max: number):
    Promise<Array<{ pkg: ZenPackage; grid: string }>> {
    const out: Array<{ pkg: ZenPackage; grid: string }> = [];
    for (let level = minLevel; level < 10 && out.length < max; level++) {
      const size = g.cellSize * 2 ** level, ix = (v: number, k: number) => Math.floor((v - g.origin[k]!) / size);
      for (let y = ix(box[1] + 1, 1); y <= ix(box[3] - 1, 1); y++) for (let x = ix(box[0] + 1, 0); x <= ix(box[2] - 1, 0); x++) {
        const name = `${dir}${g.name}_L${level}_X${x}Y${y}`;
        if (out.length >= max || !want(name) || !this.find(name)) continue;
        const p = await this.package(name).catch(() => null);
        if (p) { this.bulkOf.set(p.pkg, p.bulk); out.push({ pkg: p.pkg, grid: g.name }); }
      }
    }
    return out;
  }

  /** Exports of component classes with their properties (for levels), merged over their archetypes. */
  async components(pkg: ZenPackage): ReturnType<MapSource['components']> {
    const out: Awaited<ReturnType<MapSource['components']>> = [];
    await Promise.all(pkg.exports.map(async (e, index) => {
      const cls = this.className(e);
      if (!cls || !/Component$/.test(cls)) return;
      try {
        const { props, r } = this.readProps(pkg, e);
        // properties equal to the archetype are not saved: Blueprint components take the rest (mesh, transform)
        // from <Name>_GEN_VARIABLE of the Blueprint class; references there belong to the Blueprint's package
        const t = await this.archetype(pkg, e.templateIndex).catch(() => null);
        const from: Record<string, ZenPackage> = {};
        const merged: Props = t ? { ...t.props } : {};
        if (t) for (const k of Object.keys(t.props)) from[k] = t.from[k]!;
        for (const [k, v] of Object.entries(props)) { merged[k] = mergeValue(merged[k], v); delete from[k]; }
        out.push({ index, name: e.name, cls, props: merged, r, from });
      } catch (err) { out.push({ index, name: e.name, cls, error: (err as Error).message }); }
    }));
    return out.sort((a, b) => a.index - b.index);
  }

  private readonly archetypes = new Map<string, Promise<{ props: Props; from: Record<string, ZenPackage> } | null>>();
  private readonly templatePackages = new Map<string, Promise<{ pkg: ZenPackage; bulk: BulkReader } | null>>();

  /** Properties of an archetype object (and its own archetypes), with the package each property's references use. */
  private archetype(pkg: ZenPackage, index: bigint, depth = 0): Promise<{ props: Props; from: Record<string, ZenPackage> } | null> {
    if (depth > 6 || index === NULL_OBJECT) return Promise.resolve(null);
    const kind = indexType(index);
    if (kind === 0) return this.archetypeOf(pkg, pkg.exports[Number(index)], depth);
    const t = kind === 2 ? resolveIndex(pkg, index, this.so) : null;
    if (!t || !('package' in t)) return Promise.resolve(null);
    const key = `${t.package}#${t.hash}`;
    let hit = this.archetypes.get(key);
    if (!hit) {
      hit = (async () => {
        let p = this.templatePackages.get(t.package);
        if (!p) { p = this.package(t.package).catch(() => null); this.templatePackages.set(t.package, p); }
        const got = await p;
        return got ? this.archetypeOf(got.pkg, got.pkg.exports.find((x) => x.publicHash === t.hash), depth) : null;
      })();
      this.archetypes.set(key, hit);
    }
    return hit;
  }

  private async archetypeOf(pkg: ZenPackage, e: ZenExport | undefined, depth: number): Promise<{ props: Props; from: Record<string, ZenPackage> } | null> {
    if (!e || !this.className(e)) return null;
    const own = this.readProps(pkg, e).props;
    const base = await this.archetype(pkg, e.templateIndex, depth + 1).catch(() => null);
    const props: Props = { ...(base?.props ?? {}) }, from: Record<string, ZenPackage> = { ...(base?.from ?? {}) };
    for (const [k, v] of Object.entries(own)) { props[k] = mergeValue(props[k], v); from[k] = pkg; }
    return { props, from };
  }

  /** StaticMesh sections in UE axes with base color textures (material overrides by section material index). */
  meshParts(name: string, hash: bigint | undefined, overrides: Array<string | null>, lod = 0, size = MAP_TEXTURE_SIZE): Promise<Mesh[] | null> {
    const key = `${name}|${overrides.join(',')}|${lod}|${size}`;
    let m = this.meshes.get(key);
    if (!m) { m = this.loadMeshParts(name, hash, overrides, lod, size); this.meshes.set(key, m); }
    return m;
  }

  private async loadMeshParts(name: string, hash: bigint | undefined, overrides: Array<string | null>, lod: number, size: number): Promise<Mesh[] | null> {
    const p = await this.package(name);
    if (!p) return null;
    const e = p.pkg.exports.find((x) => this.className(x) === 'StaticMesh');
    if (!e) return null;
    void hash;
    const { props, r } = this.readProps(p.pkg, e);
    const sm = await readStaticMesh(r, p.pkg, p.bulk);
    const mats: SectionMaterial[] = ((props.StaticMaterials as Props[] | undefined) ?? []).map((m, i) => ({
      path: overrides[i] ?? this.refTarget(p.pkg, m.MaterialInterface as ObjRef)?.package ?? '', slot: String(m.MaterialSlotName ?? ''),
    }));
    for (let i = mats.length; i < overrides.length; i++) mats.push({ path: overrides[i] ?? '', slot: '' });
    const parts = lodMeshes(sm.lods[Math.min(lod, sm.lods.length - 1)]!, mats, false);
    await Promise.all(parts.map(async (part) => {
      if (!part.material) return;
      const mt = await this.materialTextures(part.material).catch(() => null);
      if (!mt?.base) return;
      const img = await this.texture(mt.base.path, mt.base.hash, size).catch(() => null);
      if (img) { part.image = img; part.texture = mt.base.path; if (hasCutout(img)) part.alphaTest = true; }
    }));
    return parts;
  }

  /** Base color and normal texture references of a material (instance), following parents. */
  async materialTextures(name: string, hash?: bigint, depth = 0): Promise<{ base: Tex | null; normal: Tex | null; names: string[] }> {
    const none = { base: null, normal: null, names: [] };
    if (depth > 6) return none;
    const p = await this.package(name);
    if (!p) return none;
    const e = this.pickExport(p.pkg, hash);
    if (!e) return none;
    let props: Props;
    try { props = this.readProps(p.pkg, e).props; } catch { return none; }
    const params = textureParams(props).flatMap((t) => {
      const target = this.refTarget(p.pkg, t.texture as ObjRef);
      return target ? [{ name: t.name, path: target.package, hash: target.hash }] : [];
    });
    const base = pickBaseColor(params), normal = pickNormal(params);
    if (base) return { base, normal, names: params.map((x) => `${x.name.trim()}: ${x.path.split('/').pop()}`) };
    const parent = this.refTarget(p.pkg, props.Parent as ObjRef);
    return parent ? this.materialTextures(parent.package, parent.hash, depth + 1) : none;
  }
}

type Tex = { name: string; path: string; hash?: bigint };
const SO = new WeakMap<Archive, ScriptObjects>();

/** Normal maps of loaded models, decoded on demand (resolveMaps). */
const NORMALS = new WeakMap<Model, Map<Mesh, () => Promise<DecodedImage | null>>>();
export const normalLoader = (model: Model, mesh: Mesh): (() => Promise<DecodedImage | null>) | null => NORMALS.get(model)?.get(mesh) ?? null;

export async function loadUasset(main: VFile, ctx: LoadContext, schema: () => Promise<Schema>): Promise<Model> {
  const info = ioArchiveInfo(main.archive);
  if (!info || !main.archive) fail('Пакеты UE5 открываются из контейнеров игры: выберите папку игры (Paks с .utoc/.ucas)');
  const game = await UeGame.open(ctx.archives.includes(main.archive!) ? ctx.archives : [main.archive!, ...ctx.archives], schema);
  const entry = (main.archive!.lookup(main.path ?? main.name) as IoEntry | null) ?? fail(`нет ${main.name} в контейнере`);
  const { pkg, bulk } = await game.open(main.archive!, entry, main.path ?? main.name);
  const exports = pkg.exports.map((e) => ({ e, cls: game.className(e) }));
  // the persistent map of a World Partition world: the whole world, streamed around the camera
  if (exports.some((x) => x.cls === 'WorldPartitionRuntimeSpatialHash')) {
    const grids = game.gridsOf(pkg);
    const world = new StalkerWorld(game, `${pkg.name}/_Generated_/`, grids);
    return {
      meshes: [], skeleton: null, motions: [], bounds: world.bounds, defaultZUp: true, cameraYaw: 0, stream: world,
      info: [`Мир World Partition: ${pkg.name.split('/').pop()}`, `Сетки: ${grids.map((g) => `${g.name} ${g.cellSize / 100} м`).join(', ')}`,
        'Ландшафт подгружается целиком (дальние участки грубее), содержимое ячеек — вокруг камеры в режиме полёта'],
    };
  }
  if (exports.some((x) => x.cls === 'World' || x.cls === 'Level')) {
    game.bulkOf.set(pkg, bulk);
    return loadMap(game, pkg, { terrainColor: await game.terrainColor(), terrainFor: (box) => game.terrainCells(pkg, box), area: () => game.areaCells(pkg) });
  }
  const mesh = exports.find((x) => x.cls === 'StaticMesh');
  if (mesh) return staticMesh(game, pkg, mesh.e, bulk);
  const tex = exports.find((x) => x.cls === 'Texture2D');
  if (tex) return texture2D(game, pkg, tex.e, bulk);
  return fail(`В пакете нет StaticMesh или Texture2D (классы: ${[...new Set(exports.map((x) => x.cls ?? 'Blueprint'))].join(', ')})`);
}

async function staticMesh(game: UeGame, pkg: ZenPackage, e: ZenExport, bulk: BulkReader): Promise<Model> {
  const { props, r } = game.readProps(pkg, e);
  const sm = await readStaticMesh(r, pkg, bulk);
  const lod = sm.lods[0]!;
  const mats: SectionMaterial[] = ((props.StaticMaterials as Props[] | undefined) ?? []).map((m) => {
    const t = game.refTarget(pkg, m.MaterialInterface as ObjRef);
    return { path: t?.package ?? '', slot: String(m.MaterialSlotName ?? '') };
  });
  const info: string[] = [`Пакет: ${pkg.name}`, `LOD: ${sm.lodCount}${sm.lodCount > 1 ? ' (показан первый)' : ''}`];
  const model = staticMeshModel(lod, mats, info);
  const notes = model.info;
  const normals = new Map<Mesh, () => Promise<DecodedImage | null>>();
  NORMALS.set(model, normals);
  // textures: one lookup per material, decoded in parallel
  const raw = (props.StaticMaterials as Props[] | undefined) ?? [];
  const byMaterial = new Map<string, Promise<{ base: Tex | null; normal: Tex | null; names: string[] }>>();
  const matOf = (i: number) => {
    const t = game.refTarget(pkg, raw[i]?.MaterialInterface as ObjRef);
    if (!t) return null;
    let p = byMaterial.get(t.package);
    if (!p) { p = game.materialTextures(t.package, t.hash).catch(() => ({ base: null, normal: null, names: [] })); byMaterial.set(t.package, p); }
    return p;
  };
  const sections = lod.sections.filter((s) => s.triangles > 0);
  await Promise.all(model.meshes.map(async (m, k) => {
    const mt = await matOf(sections[k]!.material);
    if (!mt) return;
    if (mt.base) {
      try { const img = await game.texture(mt.base.path, mt.base.hash); if (img) { m.image = img; m.texture = mt.base.path; } } catch (err) { notes.push(`Текстура ${mt.base.path}: ${(err as Error).message}`); }
    }
    if (mt.normal) { const n = mt.normal; let cached: Promise<DecodedImage | null> | null = null; normals.set(m, () => (cached ??= game.texture(n.path, n.hash).catch(() => null))); }
  }));
  for (const [path, p] of byMaterial) { const mt = await p; notes.push(`Материал ${path.split('/').pop()}: ${mt.names.join(', ') || 'текстуры не найдены'}`); }
  return model;
}

async function texture2D(game: UeGame, pkg: ZenPackage, e: ZenExport, bulk: BulkReader): Promise<Model> {
  const { props, r } = game.readProps(pkg, e);
  const t = readTexture2D(r, pkg) ?? fail('текстура не cooked');
  const img = await decodeTexture(t, bulk, TEXTURE_SIZE);
  const w = img.width, h = img.height;
  const pos = Float32Array.of(0, 0, 0, w, 0, 0, w, h, 0, 0, h, 0);
  const mesh: Mesh = {
    name: e.name, texture: pkg.name, vertexCount: 4, pos, nor: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1),
    uv: Float32Array.of(0, 1, 1, 1, 1, 0, 0, 0), bone: new Float32Array(16), weight: new Float32Array(16), indices: Uint16Array.of(0, 1, 2, 0, 2, 3), skinned: false, image: img,
  };
  const fmt = t.vt ? `${t.vt.layers.join('+')}, виртуальная (тайлы ${t.vt.tileSize}+${t.vt.border}, мипов ${t.vt.numMips})` : `${t.format}, мипов ${t.mips.length}`;
  return {
    meshes: [mesh], skeleton: null, motions: [], view2d: true, defaultZUp: false, cameraYaw: 0, bounds: { min: [0, 0, 0], max: [w, h, 0] },
    info: [`Texture2D ${t.width}×${t.height}: ${fmt}`, `Показано: ${w}×${h}`, `Пакет: ${pkg.name}`, ...['CompressionSettings', 'LODGroup', 'SRGB'].filter((k) => k in props).map((k) => `${k}: ${String(props[k])}`)],
  };
}
