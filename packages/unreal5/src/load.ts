// Opening .uasset packages of a UE5 game from its IoStore containers (the "Game folder" with Paks): StaticMesh with the
// base color textures of its material instances (looked up across all containers), Texture2D as a flat image.
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, DecodedImage, Mesh, Model, VFile } from '@gmvjs/core/types';
import { ioArchiveInfo, packageNameOf, type IoEntry } from './archive';
import { lodMeshes, pickBaseColor, pickNormal, staticMeshModel, textureParams, type SectionMaterial } from './model';
import { loadMap, type MapSource } from './map';
import { PropsReader, Reader, type ObjRef, type Props } from './props';
import type { Schema } from './schema';
import { readStaticMesh } from './staticmesh';
import { decodeTexture, readTexture2D, type BulkReader } from './texture';
import { parseZenPackage, resolveImport, ScriptObjects, type ZenExport, type ZenPackage } from './zen';

export class UeLoadError extends Error {}
const fail = (what: string): never => { throw new UeLoadError(what); };

/** Largest side of decoded textures: single assets and levels (many textures at once). */
const TEXTURE_SIZE = 2048, MAP_TEXTURE_SIZE = 512;

interface Found { archive: Archive; entry: IoEntry }

/** Packages of the opened game: lookup across containers, script objects, schema. */
export class UeGame implements MapSource {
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

  /** Exports of component classes with their properties (for levels). */
  components(pkg: ZenPackage): ReturnType<MapSource['components']> {
    const out: ReturnType<MapSource['components']> = [];
    pkg.exports.forEach((e, index) => {
      const cls = this.className(e);
      if (!cls || !/Component$/.test(cls)) return;
      try { const { props, r } = this.readProps(pkg, e); out.push({ index, name: e.name, cls, props, r }); }
      catch (err) { out.push({ index, name: e.name, cls, error: (err as Error).message }); }
    });
    return out;
  }

  /** StaticMesh sections in UE axes with base color textures (material overrides by section material index). */
  meshParts(name: string, hash: bigint | undefined, overrides: Array<string | null>, size = MAP_TEXTURE_SIZE): Promise<Mesh[] | null> {
    const key = `${name}|${overrides.join(',')}|${size}`;
    let m = this.meshes.get(key);
    if (!m) { m = this.loadMeshParts(name, hash, overrides, size); this.meshes.set(key, m); }
    return m;
  }

  private async loadMeshParts(name: string, hash: bigint | undefined, overrides: Array<string | null>, size: number): Promise<Mesh[] | null> {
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
    const parts = lodMeshes(sm.lods[0]!, mats, false);
    await Promise.all(parts.map(async (part) => {
      if (!part.material) return;
      const mt = await this.materialTextures(part.material).catch(() => null);
      if (!mt?.base) return;
      const img = await this.texture(mt.base.path, mt.base.hash, size).catch(() => null);
      if (img) { part.image = img; part.texture = mt.base.path; }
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
  if (exports.some((x) => x.cls === 'World' || x.cls === 'Level')) return loadMap(game, pkg);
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
