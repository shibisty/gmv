// X-Ray 2.0 models (S.T.A.L.K.E.R. 2 prototype, 2011): resources/exported/models/…/*.model and *.skinned_model are vfs snapshots (vfs.ts):
//   render/<surface>/vertices  u32 count + vertices: static 56 bytes (vert_static: P, N, T, B f32×3, uv f32×2),
//                              skinned 76 bytes (vert_boned_4w: u16 bones×4, P, N, T, B, f32 weights×3, uv) — render/engine/model_format.h;
//   render/<surface>/indices   u32 count + u16 indices (triangle list);
//   render/<surface>/export_properties  text config: bounds, source.texture_name (the texture assigned in Maya), type (0/47), version;
//   collision/, hq_collision/   physics meshes (not shown);
//   skinned: skeleton = "resources/animations/skeletons/<name>" (→ exported/animations/skeletons/<name>.skeleton, a Lua table of the
//   bone hierarchy) and render/bind_pose: u16 count, [name, f32×3 translation, f32×3 angles, f32×3 scale] in model space.
// Materials come from the sources: sources/models/<same path>/settings → material_settings.<surface>.material_name →
//   sources/material_instances/<name>.material (texture_diffuse, texture_normal, use_alpha_test; values inherit from
//   sources/materials/*.material through __super_tables and create_reference). Textures: sources/textures/<name>.tga.
// Left-handed coordinates, Y up, metres.
import { normPath } from '@gmvjs/core/binary';
import { boundsOf, skinnedBounds } from '@gmvjs/core/geometry';
import { rigidInv, mulCol } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Archive, Mesh, Model, VFile } from '@gmvjs/core/types';
import { isCall, isTable, parseLuaConfig, tbl, type LuaTable, type LuaValue } from './config';
import { parseVfs, vfsBytes, type VfsFile } from './vfs';

const dec = new TextDecoder('latin1');
const text = (u: Uint8Array | null) => (u ? dec.decode(u) : '');

export interface Xr2Surface { name: string; pos: Float32Array; nor: Float32Array; uv: Float32Array; bone?: Float32Array; weight?: Float32Array; indices: Uint16Array | Uint32Array; texture: string }

/** Vertices of one surface: static (56 bytes) or skinned (76 bytes). */
export function parseVertices(u: Uint8Array): { count: number; stride: number; pos: Float32Array; nor: Float32Array; uv: Float32Array; bone?: Float32Array; weight?: Float32Array } {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), count = dv.getUint32(0, true);
  const stride = count ? (u.length - 4) / count : 0;
  if (stride !== 56 && stride !== 76) throw new Error(`vertices: неизвестный формат вершин (${u.length - 4} байт на ${count} вершин)`);
  const skinned = stride === 76, pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const bone = skinned ? new Float32Array(count * 4) : undefined, weight = skinned ? new Float32Array(count * 4) : undefined;
  const at = skinned ? 8 : 0;
  for (let v = 0; v < count; v++) {
    const o = 4 + v * stride;
    for (let k = 0; k < 3; k++) { pos[v * 3 + k] = dv.getFloat32(o + at + k * 4, true); nor[v * 3 + k] = dv.getFloat32(o + at + 12 + k * 4, true); }
    const t = o + stride - 8;
    uv[v * 2] = dv.getFloat32(t, true); uv[v * 2 + 1] = dv.getFloat32(t + 4, true);
    if (bone && weight) {
      let rest = 1;
      for (let k = 0; k < 4; k++) {
        bone[v * 4 + k] = dv.getUint16(o + k * 2, true);
        const w = k < 3 ? dv.getFloat32(o + 56 + k * 4, true) : Math.max(0, rest);
        weight[v * 4 + k] = w; rest -= w;
      }
    }
  }
  return { count, stride, pos, nor, uv, bone, weight };
}

export function parseIndices(u: Uint8Array, vertices: number): Uint16Array | Uint32Array {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = dv.getUint32(0, true);
  if (4 + n * 2 !== u.length) throw new Error(`indices: ${n} индексов не совпадают с размером ${u.length}`);
  const out = vertices > 65535 ? new Uint32Array(n) : new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const x = dv.getUint16(4 + i * 2, true);
    if (x >= vertices) throw new Error(`indices: индекс ${x} вне ${vertices} вершин`);
    out[i] = x;
  }
  return out;
}

// ---------- materials ----------

/** Reads sources/… text files through the archive the model came from (the resources folder). */
export type SourceReader = (path: string) => Promise<Uint8Array | null>;

const unwrap = (v: LuaValue | undefined): LuaValue | undefined => (isCall(v) && v.call === 'create_property_table' ? v.args[0] : v);

/** Values of the editor's Lua tables (materials, library objects) with __super_tables inheritance and create_reference links into sources/materials/*.material. */
export class MaterialResolver {
  private modules = new Map<string, Promise<LuaTable | null>>();
  constructor(private read: SourceReader) {}
  module(path: string): Promise<LuaTable | null> {
    const key = normPath(path);
    let m = this.modules.get(key);
    if (!m) {
      m = this.read(key).then((u) => { try { return u ? parseLuaConfig(text(u)) : null; } catch { return null; } });
      this.modules.set(key, m);
    }
    return m;
  }
  /** "modules['materials/metal.material'].material.g_stage.effect.texture_diffuse" → the value. */
  async ref(s: string, depth = 0): Promise<LuaValue | undefined> {
    const m = /^modules\['([^']+)'\](.+)$/.exec(s);
    if (!m || depth > 16) return undefined;
    let cur: LuaValue | undefined = await this.module(m[1]!);
    // .name and ["name"] steps: …library["guid"].objects["plates_1(29)"]
    for (const k of m[2]!.matchAll(/\.([A-Za-z_]\w*)|\["((?:[^"\\]|\\.)*)"\]/g)) {
      cur = await this.get(cur, k[1] ?? k[2]!, depth + 1);
      if (cur === undefined) return undefined;
    }
    return cur;
  }
  async get(t: LuaValue | undefined, key: string, depth = 0): Promise<LuaValue | undefined> {
    const tb = tbl(unwrap(t));
    if (!tb || depth > 16) return undefined;
    let v: LuaValue | undefined = tb[key];
    if (isCall(v) && v.call === 'create_reference' && typeof v.args[0] === 'string') return this.ref(v.args[0], depth + 1);
    if (v !== undefined) return v;
    for (const s of Object.values(tbl(tb.__super_tables) ?? {})) {
      if (typeof s !== 'string') continue;
      v = await this.get(await this.ref(s, depth + 1), key, depth + 1);
      if (v !== undefined) return v;
    }
    return undefined;
  }
  async value(t: LuaValue | undefined, key: string): Promise<LuaValue | undefined> {
    const v = await this.get(t, key);
    return isTable(unwrap(v)) ? this.get(v, 'value') : v;
  }
}

export interface Xr2Material { diffuse?: string; normal?: string; alphaTest?: boolean }

export async function readMaterial(res: MaterialResolver, name: string): Promise<Xr2Material | null> {
  const root = await res.module(`material_instances/${normPath(name)}.material`);
  if (!root) return null;
  const effect = await res.get(await res.get(await res.get(root, 'material'), 'g_stage'), 'effect');
  const str = async (k: string) => { const v = await res.value(effect, k); return typeof v === 'string' && v ? normPath(v) : undefined; };
  const useDiffuse = await res.value(effect, 'use_tdiffuse');
  const out: Xr2Material = {};
  const d = await str('texture_diffuse');
  if (d && useDiffuse !== false) out.diffuse = d;
  const n = await str('texture_normal');
  if (n) out.normal = n;
  if ((await res.value(effect, 'use_alpha_test')) === true) out.alphaTest = true;
  return out;
}

// ---------- skeleton ----------

export interface Xr2Bone { name: string; parent: number }
export interface BindBone { name: string; pos: number[]; angles: number[]; scale: number[] }

/** .skeleton: `object_movement = { Root = { Hips = { … } } }` — nested tables are bones. */
export function parseSkeleton(src: string): Xr2Bone[] {
  const out: Xr2Bone[] = [];
  const walk = (t: LuaTable, parent: number) => {
    for (const [k, v] of Object.entries(t)) {
      if (!isTable(v)) continue;
      out.push({ name: k, parent });
      walk(v, out.length - 1);
    }
  };
  walk(parseLuaConfig(src), -1);
  return out;
}

export function parseBindPose(u: Uint8Array): BindBone[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = dv.getUint16(0, true), out: BindBone[] = [];
  let p = 2;
  for (let i = 0; i < n; i++) {
    let name = '';
    while (p < u.length && u[p]) name += String.fromCharCode(u[p++]!);
    p++;
    if (p + 36 > u.length) throw new Error('bind_pose обрезан');
    const f = Array.from({ length: 9 }, (_, k) => dv.getFloat32(p + k * 4, true));
    out.push({ name, pos: f.slice(0, 3), angles: f.slice(3, 6), scale: f.slice(6, 9) });
    p += 36;
  }
  return out;
}

/**
 * Bone matrix of a frame (animation/anim_track_common.h frame_matrix = scale · create_rotation(angles) · translation,
 * math_float4x4_inline.h create_rotation; row vectors). In gmv's column-major array the row-vector rows i, j, k, c go as they are.
 */
export function frameMatrix(pos: number[], a: number[], scale: number[] = [1, 1, 1]): Float64Array {
  const [sx, cx] = [Math.sin(a[0]!), Math.cos(a[0]!)], [sy, cy] = [Math.sin(a[1]!), Math.cos(a[1]!)], [sz, cz] = [Math.sin(a[2]!), Math.cos(a[2]!)];
  const i = [cy * cz, -cy * sz, sy], j = [sy * sx * cz + cx * sz, -sx * sy * sz + cx * cz, -sx * cy], k = [-cx * sy * cz + sx * sz, cx * sy * sz + sx * cz, cx * cy];
  const m = new Float64Array(16);
  [i, j, k].forEach((row, r) => { for (let c = 0; c < 3; c++) m[r * 4 + c] = row[c]! * scale[r]!; });
  m[12] = pos[0]!; m[13] = pos[1]!; m[14] = pos[2]!; m[15] = 1;
  return m;
}

/** Skeleton nodes: local matrices from the bind_pose model-space ones, offset = the inverse bind matrix. */
export function skeletonNodes(bones: Xr2Bone[], bind: BindBone[]): SkeletonNode[] {
  const byName = new Map(bind.map((b) => [b.name, b]));
  const world: Float64Array[] = [];
  bones.forEach((b, i) => {
    const bb = byName.get(b.name);
    world[i] = bb ? frameMatrix(bb.pos, bb.angles) : b.parent >= 0 ? world[b.parent]! : frameMatrix([0, 0, 0], [0, 0, 0]);
  });
  return bones.map((b, i) => ({ name: b.name, parent: b.parent, local: b.parent >= 0 ? mulCol(rigidInv(world[b.parent]!), world[i]!) : world[i]!, offset: rigidInv(world[i]!) }));
}

// ---------- model ----------

/** The resources root of a model path: "…/exported/models/props/x.model" → ["…/", "props/x.model"]. */
export function splitModelPath(path: string): { root: string; rel: string } | null {
  const p = normPath(path), i = p.lastIndexOf('exported/models/');
  return i < 0 ? null : { root: p.slice(0, i), rel: p.slice(i + 'exported/models/'.length) };
}

function surfaceNames(files: Map<string, VfsFile>, settings: LuaTable | null): string[] {
  const all = [...new Set([...files.keys()].map((p) => /^render\/([^/]+)\/vertices$/.exec(p)?.[1]).filter((x): x is string => !!x))];
  const lod0 = tbl(tbl(tbl(settings?.lod_hierrarchy)?.LOD0)?.surfaces);
  if (lod0) {
    const listed = Object.keys(lod0).map((s) => s.toLowerCase()), pick = all.filter((s) => listed.includes(s));
    if (pick.length) return pick;
  }
  return all;
}

export interface Xr2LoadOptions { read: SourceReader; name: string; path?: string }

export async function buildModel(u: Uint8Array, opt: Xr2LoadOptions): Promise<Model> {
  const files = parseVfs(u);
  const split = opt.path ? splitModelPath(opt.path) : null;
  const src = (p: string) => opt.read(`${split?.root ?? ''}sources/${p}`);
  let settings: LuaTable | null = null;
  if (split) { const s = await src(`models/${split.rel}/settings`); if (s) { try { settings = parseLuaConfig(text(s)); } catch { /* no materials */ } } }
  const res = new MaterialResolver(src), matNames = tbl(settings?.material_settings);
  const info = [`X-Ray 2.0 (S.T.A.L.K.E.R. 2, 2011): ${opt.name}`];
  const missing: string[] = [];
  // skeleton
  let bones: Xr2Bone[] | null = null, bind: BindBone[] | null = null, skPath = '';
  const skRef = /skeleton\s*=\s*"([^"]+)"/.exec(text(vfsBytes(u, files.get('skeleton'))))?.[1];
  const bp = vfsBytes(u, files.get('render/bind_pose'));
  if (skRef && bp) {
    skPath = normPath(skRef).replace(/^resources\//, '') + '.skeleton';
    const sk = await opt.read(`${split?.root ?? ''}exported/${skPath}`) ?? await opt.read(skPath);
    try {
      bind = parseBindPose(bp);
      bones = sk ? parseSkeleton(text(sk)) : bind.map((b) => ({ name: b.name, parent: -1 }));
      info.push(sk ? `Скелет: ${skPath} (${bones.length} костей)` : `Скелет ${skPath} не найден — кости без иерархии (${bones.length})`);
    } catch (e) { info.push(`Скелет не прочитан: ${(e as Error).message}`); bones = null; bind = null; }
  }
  const idx = bones ? new Map(bones.map((b, i) => [b.name, i])) : null;
  const bindToNode = idx && bind ? bind.map((b) => idx.get(b.name) ?? 0) : null;
  const meshes: Mesh[] = [];
  for (const s of surfaceNames(files, settings)) {
    const g = parseVertices(vfsBytes(u, files.get(`render/${s}/vertices`))!);
    const ib = vfsBytes(u, files.get(`render/${s}/indices`));
    if (!ib) continue;
    const indices = parseIndices(ib, g.count);
    const skinned = !!(bindToNode && g.bone);
    const bone = new Float32Array(g.count * 4), weight = g.weight ?? new Float32Array(g.count * 4);
    if (skinned) for (let i = 0; i < bone.length; i++) bone[i] = bindToNode![g.bone![i]!] ?? 0;
    else if (!g.weight) for (let i = 0; i < g.count; i++) weight[i * 4] = 1;
    const mesh: Mesh = { name: s, texture: '', vertexCount: g.count, pos: g.pos, nor: g.nor, uv: g.uv, bone, weight, indices, skinned };
    const mname = tbl(Object.entries(matNames ?? {}).find(([k]) => k.toLowerCase() === s)?.[1])?.material_name;
    if (typeof mname === 'string' && mname) {
      mesh.material = mname;
      const m = await readMaterial(res, mname).catch(() => null);
      if (!m) missing.push(mname);
      else {
        if (m.diffuse) mesh.texture = `textures/${m.diffuse}`;
        if (m.normal) mesh.normalMap = `textures/${m.normal}`;
        if (m.alphaTest) mesh.alphaTest = true;
      }
    }
    if (!mesh.texture) {
      const t = /texture_name\s*=\s*"([^"]*)"/.exec(text(vfsBytes(u, files.get(`render/${s}/export_properties`))))?.[1];
      if (t) mesh.texture = `textures/${normPath(t)}`;
    }
    meshes.push(mesh);
  }
  if (!meshes.length) throw new Error('В модели нет частей render/*/vertices');
  info.splice(1, 0, `Частей: ${meshes.length}${settings ? '' : split ? ' (нет sources/models/…/settings — текстуры по export_properties)' : ''}`);
  if (missing.length) info.push(`Не найдены материалы: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}`);
  const skeleton = bones && bind ? new NodeSkeleton(skeletonNodes(bones, bind)) : null;
  const model: Model = { meshes, skeleton, motions: [], bounds: skeleton ? skinnedBounds(skeleton, meshes) : boundsOf(meshes), info, flipZ: true };
  if (skPath) model.meta = { xr2Skeleton: skPath };
  return model;
}

/** The format plugin's load: sources/… and the skeleton are read from the same archive/folder (or among the selected files). */
export async function loadXr2Model(main: VFile, ctx: LoadContext): Promise<Model> {
  const u = new Uint8Array(await main.arrayBuffer());
  const arcs: Archive[] = [...(main.archive ? [main.archive] : []), ...ctx.archives.filter((a) => a !== main.archive)];
  const read: SourceReader = async (p) => {
    const q = normPath(p);
    for (const a of arcs) { const e = a.lookup(q); if (e) return a.read(e); }
    return ctx.readPath(q);
  };
  return buildModel(u, { read, name: main.name, path: main.path ?? main.webkitRelativePath ?? main.name });
}
