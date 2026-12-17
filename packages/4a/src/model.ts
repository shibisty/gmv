// 4A Engine models (Metro 2033; Last Light and Redux: a self-contained .model with LODs in 0x0f and the skeleton in 0x18): meshes/<…>.model, .mesh, .skeleton.
// Everything is chunks (u32 id, u32 size). Model: 0x01 header (u16 version, u16 shader?, AABB, sphere), 0x09 = meshes
// (nested chunks 0, 1, 2…: 0x01 header, 0x02 "texture\0shader\0material", 0x03 or 0x05 = vertices, 0x04 = u16 indices).
// 0x03 (static): u32 type, u32 count, 32-byte vertices: position f32×3, normal/tangent/binormal D3DCOLOR, UV f32×2.
// 0x05 (skinned): u8 n, n skeleton bone numbers, n×60 bytes (bone OBBs), u32 count, 32-byte vertices:
//   position s16×3 / 2720 (+ s16), normal, tangent, binormal, u8×4 bones (table index × 3), u8×4 weights, UV s16×2 / 2048.
// Skinned .model: 0x14 skeleton name, 0x10 = u32 LOD count and mesh name strings (comma-separated) -> meshes/<name>.mesh.
// .skeleton: 0x0d = u32 crc, u16 bone count; bone: name, parent, angles f32×3, position f32×3, u16.
// Bone rotation = Ry(y)·Rx(x)·Rz(z) (fitted to the geometry: joints lie on the limb axes), left-handed, Y up.
// Mesh vertices are already in the bind pose.
import { boundsOf, skinnedBounds } from '@gmvjs/core/geometry';
import type { LoadContext } from '@gmvjs/core/plugin';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Archive, Mesh, Model, NodeMotion, VFile } from '@gmvjs/core/types';
import { cfgGet, parseMetroInlineConfig, type CfgNode } from './config';
import { metroMotionHeader, parseMetroMotion } from './motion';
import { isMetroM2, metroM2Header, parseMetroM2 } from './motion-m2';

interface Chunk { id: number; data: Uint8Array }
export function metroChunks(u: Uint8Array): Chunk[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), out: Chunk[] = [];
  for (let p = 0; p + 8 <= u.length;) {
    const id = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    if (p + 8 + size > u.length) break;
    out.push({ id, data: u.subarray(p + 8, p + 8 + size) });
    p += 8 + size;
  }
  return out;
}
const dvOf = (u: Uint8Array) => new DataView(u.buffer, u.byteOffset, u.byteLength);
const cstrs = (u: Uint8Array) => new TextDecoder('windows-1251').decode(u).split('\0');
const nrm = (dv: DataView, o: number, out: number[]) => {
  const x = (dv.getUint8(o + 2) / 255) * 2 - 1, y = (dv.getUint8(o + 1) / 255) * 2 - 1, z = (dv.getUint8(o) / 255) * 2 - 1, l = Math.hypot(x, y, z) || 1;
  out.push(x / l, y / l, z / l);
};

export interface MetroPart {
  texture: string; shader: string; material: string;
  /** Last Light / Redux: surface name (m_<texture>, head_umtl…) — presets change texture and shader by it; "collision_part_N" — collision. */
  surface?: string;
  pos: number[]; nor: number[]; uv: number[]; idx: number[];
  /** For skinned meshes: 4 skeleton bone numbers and weights per vertex. */
  bones?: number[]; weights?: number[];
}

/** Meshes from the contents of chunk 0x09. */
export function parseMetroMeshes(model9: Uint8Array): MetroPart[] {
  const out: MetroPart[] = [];
  for (const m of metroChunks(model9)) {
    const sub = metroChunks(m.data), tx = sub.find((c) => c.id === 2), sv = sub.find((c) => c.id === 3), dvb = sub.find((c) => c.id === 5);
    const vbIdx = sub.findIndex((c) => c.id === 3 || c.id === 5), ib = vbIdx >= 0 ? sub[vbIdx + 1] : undefined;
    if ((!sv && !dvb) || !ib) continue;
    const [texture = '', shader = '', material = '', surface = ''] = tx ? cstrs(tx.data) : [];
    const part: MetroPart = { texture, shader, material, pos: [], nor: [], uv: [], idx: [] };
    if (/^[\w.\\/-]+$/.test(surface)) part.surface = surface;
    if (sv) {
      const d = dvOf(sv.data), n = d.getUint32(4, true);
      for (let i = 0; i < n && 8 + i * 32 + 32 <= sv.data.length; i++) {
        const o = 8 + i * 32;
        part.pos.push(d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true));
        nrm(d, o + 12, part.nor);
        part.uv.push(d.getFloat32(o + 24, true), d.getFloat32(o + 28, true));
      }
    } else {
      const u = dvb!.data, d = dvOf(u), nb = u[0]!, remap = Array.from(u.subarray(1, 1 + nb)), base = 1 + nb * 61, n = d.getUint32(base, true);
      part.bones = []; part.weights = [];
      for (let i = 0; i < n && base + 4 + i * 32 + 32 <= u.length; i++) {
        const o = base + 4 + i * 32;
        part.pos.push(d.getInt16(o, true) / 2720, d.getInt16(o + 2, true) / 2720, d.getInt16(o + 4, true) / 2720);
        nrm(d, o + 8, part.nor);
        let ws = 0;
        for (let k = 0; k < 4; k++) ws += u[o + 24 + k]!;
        for (let k = 0; k < 4; k++) { part.bones.push(remap[Math.floor(u[o + 20 + k]! / 3)] ?? 0); part.weights.push(ws ? u[o + 24 + k]! / ws : k === 0 ? 1 : 0); }
        part.uv.push(d.getInt16(o + 28, true) / 2048, d.getInt16(o + 30, true) / 2048);
      }
    }
    const d = dvOf(ib.data), c1 = d.getUint16(0, true), c2 = d.getUint16(2, true), max = (ib.data.length - 4) >> 1;
    const ni = Math.min(c2 ? c1 * 3 : max, max), nv = part.pos.length / 3;
    for (let i = 0; i < ni; i++) { const v = d.getUint16(4 + i * 2, true); part.idx.push(v < nv ? v : 0); }
    out.push(part);
  }
  return out;
}

export interface MetroBone { name: string; parent: string; rot: number[]; pos: number[]; /** Last Light / Redux: rotation as a quaternion x, y, z, w. */ q?: number[] }

/** Skeleton bones; crc (u32 at the start of chunk 0x0d) matches the crc in animations, motionFolders are the motions folders (chunk 0x13). */
export function parseMetroSkeletonInfo(u: Uint8Array): { bones: MetroBone[]; crc: number; motionFolders: string[] } {
  const all = metroChunks(u), c = all.find((x) => x.id === 0x0d), m = all.find((x) => x.id === 0x13);
  const crc = c && c.data.length >= 4 ? dvOf(c.data).getUint32(0, true) : 0;
  const motionFolders = m ? (cstrs(m.data)[0] ?? '').split(',').map((x) => x.trim().toLowerCase().replace(/\\/g, '/')).filter(Boolean) : [];
  return { bones: parseMetroSkeleton(u), crc, motionFolders };
}

export function parseMetroSkeleton(u: Uint8Array): MetroBone[] {
  const c = metroChunks(u).find((x) => x.id === 0x0d);
  if (!c) throw new Error('В .skeleton нет чанка костей');
  const d = dvOf(c.data), n = d.getUint16(4, true), out: MetroBone[] = [], dec = new TextDecoder('windows-1251');
  let p = 6;
  const sz = () => { let e = p; while (e < c.data.length && c.data[e]) e++; const s = dec.decode(c.data.subarray(p, e)); p = e + 1; return s; };
  for (let i = 0; i < n && p < c.data.length; i++) {
    const name = sz(), parent = sz();
    const rot = [0, 1, 2].map((k) => d.getFloat32(p + k * 4, true)), pos = [0, 1, 2].map((k) => d.getFloat32(p + 12 + k * 4, true));
    p += 26;
    out.push({ name, parent, rot, pos });
  }
  return out;
}

/**
 * Local bone matrix from a quaternion (x, y, z, w) and translation (column-major). The stored quaternion is the conjugate of the
 * rotation (row-vector convention of the engine): checked on Redux weapons — joints lie 4 mm from the geometry, 13 cm without it.
 */
export function metroBoneLocalQ(q: number[], pos: number[]): Float64Array {
  let [x, y, z, w] = q as [number, number, number, number];
  x = -x; y = -y; z = -z;
  const l = Math.hypot(x, y, z, w) || 1;
  x /= l; y /= l; z /= l; w /= l;
  const m = new Float64Array(16);
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w);
  m[4] = 2 * (x * y - z * w); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z + x * w);
  m[8] = 2 * (x * z + y * w); m[9] = 2 * (y * z - x * w); m[10] = 1 - 2 * (x * x + y * y);
  m[12] = pos[0]!; m[13] = pos[1]!; m[14] = pos[2]!; m[15] = 1;
  return m;
}

/** Skeleton embedded in a Last Light / Redux .model (chunk 0x18: u8 + inline config "skeleton": bones rec_N { name, parent, q, t }). */
export function parseMetroEmbeddedSkeleton(u: Uint8Array): { bones: MetroBone[]; crc: number; motionFolders: string[]; locators: MetroBone[] } {
  const root = parseMetroInlineConfig(u, 1)[0];
  if (!root) throw new Error('Скелет 4A: пустой конфиг');
  const top = root.value as CfgNode[], crc = Number(cfgGet(top, 'crc')?.value ?? 0), motions = String(cfgGet(top, 'motions')?.value ?? '');
  const bones: MetroBone[] = [];
  for (const sec of (cfgGet(top, 'bones')?.value as CfgNode[] | undefined) ?? []) {
    if (sec.type !== 'section') continue;
    const rec = sec.value as CfgNode[], q = cfgGet(rec, 'q')?.value as number[] | undefined, t = cfgGet(rec, 't')?.value as number[] | undefined;
    bones.push({ name: String(cfgGet(rec, 'name')?.value ?? ''), parent: String(cfgGet(rec, 'parent')?.value ?? ''), rot: [0, 0, 0], pos: t ?? [0, 0, 0], q: q ?? [0, 0, 0, 1] });
  }
  const locators: MetroBone[] = [];
  for (const sec of (cfgGet(top, 'locators')?.value as CfgNode[] | undefined) ?? []) {
    if (sec.type !== 'section') continue;
    const rec = sec.value as CfgNode[], q = cfgGet(rec, 'q')?.value as number[] | undefined, t = cfgGet(rec, 't')?.value as number[] | undefined;
    locators.push({ name: String(cfgGet(rec, 'name')?.value ?? ''), parent: String(cfgGet(rec, 'parent')?.value ?? ''), rot: [0, 0, 0], pos: t ?? [0, 0, 0], q: q ?? [0, 0, 0, 1] });
  }
  return { bones, crc, motionFolders: motions.split(',').map((x) => x.trim().toLowerCase().replace(/\\/g, '/')).filter(Boolean), locators };
}

/**
 * Last Light / Redux skeleton file *.skeleton.bin: u8 flags (0x14 = string table, no sections), chunk 1 = data, chunk 2 = string table
 * (u32 count + strings). Data: u32 version, u32 crc, facefx (string number), motions (string number), u32 bone count, then bones of
 * 38 bytes: name and parent (string numbers), q x, y, z, w, t x, y, z, u16 body part. Locators and the rest follow; not needed here.
 */
export function parseMetroSkeletonBin(u: Uint8Array): { bones: MetroBone[]; crc: number; motionFolders: string[]; locators: MetroBone[] } {
  const dv = dvOf(u);
  if (u.length < 30 || !(u[0]! & 4) || dv.getUint32(1, true) !== 1) throw new Error('Скелет 4A (.skeleton.bin): неизвестный формат');
  const size = dv.getUint32(5, true), at = 9;
  if (at + size + 12 > u.length || dv.getUint32(at + size, true) !== 2) throw new Error('Скелет 4A (.skeleton.bin): нет таблицы строк');
  const st = at + size + 8, count = dv.getUint32(st, true), strs: string[] = [];
  for (let p = st + 4; strs.length < count && p < u.length;) {
    let e = p;
    while (e < u.length && u[e] !== 0) e++;
    strs.push(new TextDecoder('latin1').decode(u.subarray(p, e)));
    p = e + 1;
  }
  const str = (o: number) => { const i = dv.getUint32(o, true); if (i >= strs.length) throw new Error('Скелет 4A (.skeleton.bin): плохая строка'); return strs[i]!; };
  const crc = dv.getUint32(at + 4, true), motions = str(at + 12), n = dv.getUint32(at + 16, true);
  if (at + 20 + n * 38 > at + size) throw new Error('Скелет 4A (.skeleton.bin): кости за пределами данных');
  const bones: MetroBone[] = [];
  for (let i = 0, p = at + 20; i < n; i++, p += 38) {
    const f = (k: number) => dv.getFloat32(p + 8 + k * 4, true);
    bones.push({ name: str(p), parent: str(p + 4), rot: [0, 0, 0], q: [f(0), f(1), f(2), f(3)], pos: [f(4), f(5), f(6)] });
  }
  // locators (attachment points: loc_ammo_rifle, weapon points…): u32 count, 37 bytes each: name, parent, q, t, u8 flags
  const locators: MetroBone[] = [];
  let lp = at + 20 + n * 38;
  const nl = lp + 4 <= at + size ? dv.getUint32(lp, true) : 0;
  lp += 4;
  if (nl < 4096 && lp + nl * 37 <= at + size) {
    try {
      for (let i = 0; i < nl; i++, lp += 37) {
        const f = (k: number) => dv.getFloat32(lp + 8 + k * 4, true);
        locators.push({ name: str(lp), parent: str(lp + 4), rot: [0, 0, 0], q: [f(0), f(1), f(2), f(3)], pos: [f(4), f(5), f(6)] });
      }
    } catch { locators.length = 0; }
  }
  return { bones, crc, motionFolders: motions.split(',').map((x) => x.trim().toLowerCase().replace(/\\/g, '/')).filter(Boolean), locators };
}

/** Local bone matrix (column-major): Ry(y)·Rx(x)·Rz(z) plus translation. */
export function metroBoneLocal(rot: number[], pos: number[]): Float64Array {
  const [x, y, z] = rot as [number, number, number];
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  // R = Ry * Rx * Rz, elements r[row][column]
  const r = [
    [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx],
    [cx * sz, cx * cz, -sx],
    [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx],
  ];
  const m = new Float64Array(16);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) m[col * 4 + row] = r[row]![col]!;
  m[12] = pos[0]!; m[13] = pos[1]!; m[14] = pos[2]!; m[15] = 1;
  return m;
}

function skeletonNodes(bones: MetroBone[]): SkeletonNode[] {
  const index = new Map(bones.map((b, i) => [b.name, i]));
  const parent = bones.map((b) => index.get(b.parent) ?? -1);
  const local = bones.map((b) => (b.q ? metroBoneLocalQ(b.q, b.pos) : metroBoneLocal(b.rot, b.pos))), world: Float64Array[] = new Array(bones.length);
  const mul = (a: Float64Array, b: Float64Array) => {
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
    return o;
  };
  const visit = (i: number, depth = 0): Float64Array => {
    if (world[i]) return world[i]!;
    const p = parent[i]!;
    return (world[i] = p >= 0 && depth < 256 ? mul(visit(p, depth + 1), local[i]!) : local[i]!);
  };
  return bones.map((b, i) => {
    const w = visit(i), inv = new Float64Array(16);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) inv[c * 4 + r] = w[r * 4 + c]!;
    for (let r = 0; r < 3; r++) inv[12 + r] = -(w[r * 4]! * w[12]! + w[r * 4 + 1]! * w[13]! + w[r * 4 + 2]! * w[14]!);
    inv[15] = 1;
    return { name: b.name, parent: parent[i]!, local: local[i]!, offset: inv };
  });
}

/**
 * Bind-pose matrix of a bone or locator in model space (row vector × M, translation in the last row — the same layout
 * as level poses), or null if the model has no such point.
 */
export function metroAttachMatrix(d: MetroModelData, name: string): number[] | null {
  const all = [...(d.bones ?? []), ...(d.locators ?? [])];
  const index = new Map(all.map((b, i) => [b.name.toLowerCase(), i]));
  let i = index.get(name.toLowerCase());
  if (i === undefined) return null;
  let m: Float64Array | null = null;
  for (let g = 0; i !== undefined && g < 256; g++) {
    const b: MetroBone = all[i]!, local = b.q ? metroBoneLocalQ(b.q, b.pos) : metroBoneLocal(b.rot, b.pos);
    m = m ? mulCol(local, m) : local; // parent world = parent local · …
    i = b.parent ? index.get(b.parent.toLowerCase()) : undefined;
  }
  return Array.from(m!);
}

/** Column-major product a·b. */
function mulCol(a: Float64Array, b: Float64Array): Float64Array {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
  return o;
}

/** Collision geometry inside a Last Light / Redux model (surface "collision_part_N"): not shown by default. */
export const isCollisionPart = (p: MetroPart): boolean => /^collision/i.test(p.surface ?? '');

/** Model preset (chunk 0x20): "wet", "bloody", a character's head; changes texture and shader of surfaces by name. */
export interface MetroPreset { name: string; voice: string; overrides: Array<{ surface: string; texture: string; shader: string }> }

/** Chunk 0x20: u16 count; preset = name\0, \0, voice\0, u16 count, (surface\0 texture\0 shader\0) × count. */
export function parseMetroPresets(u: Uint8Array): MetroPreset[] {
  const dv = dvOf(u), dec = new TextDecoder('windows-1251'), out: MetroPreset[] = [];
  let p = 0;
  const str = () => { let e = p; while (e < u.length && u[e]) e++; if (e >= u.length) throw new Error('preset'); const s = dec.decode(u.subarray(p, e)); p = e + 1; return s; };
  const u16 = () => { if (p + 2 > u.length) throw new Error('preset'); const v = dv.getUint16(p, true); p += 2; return v; };
  try {
    const n = u16();
    for (let i = 0; i < n; i++) {
      const name = str(); str(); const voice = str(), k = u16(), overrides: MetroPreset['overrides'] = [];
      for (let j = 0; j < k; j++) overrides.push({ surface: str().toLowerCase(), texture: str(), shader: str() });
      out.push({ name, voice, overrides });
    }
  } catch { return out; }
  return out;
}

/** Parts with the preset's texture and shader (by surface name; an empty string keeps the part's own). */
export function applyMetroPreset(parts: MetroPart[], preset: MetroPreset | undefined): MetroPart[] {
  if (!preset) return parts;
  const by = new Map(preset.overrides.map((o) => [o.surface, o]));
  return parts.map((p) => {
    const o = p.surface ? by.get(p.surface.toLowerCase()) : undefined;
    return o ? { ...p, texture: o.texture || p.texture, shader: o.shader || p.shader } : p;
  });
}

export function partsToMeshes(parts: MetroPart[], skinned: boolean, keepEmpty = false): Mesh[] {
  return parts.filter((p) => keepEmpty || p.idx.length).map((p) => {
    const n = p.pos.length / 3, bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
    if (skinned && p.bones) { bone.set(p.bones); weight.set(p.weights!); } else for (let i = 0; i < n; i++) weight[i * 4] = 1;
    return {
      name: p.texture || '?', texture: p.texture, shader: p.shader, material: p.material, vertexCount: n,
      pos: Float32Array.from(p.pos), nor: Float32Array.from(p.nor), uv: Float32Array.from(p.uv), bone, weight,
      indices: n > 65535 ? Uint32Array.from(p.idx) : Uint16Array.from(p.idx), skinned: skinned && !!p.bones,
      alphaTest: /aref|wallmark|alpha/i.test(p.shader) || undefined,
      defaultHidden: /^\$|^light\\/i.test(p.texture) || isCollisionPart(p) || undefined,
    };
  });
}

/** The ".../meshes/" root from the file path inside an archive or folder. */
export function meshesRoot(path: string): string {
  const p = path.toLowerCase().replace(/\\/g, '/'), i = p.lastIndexOf('meshes/');
  return i >= 0 ? path.slice(0, i + 7) : '';
}

export interface MetroModelData {
  parts: MetroPart[];
  bones: MetroBone[] | null;
  skeletonCrc: number;
  /** Animation folders relative to content/motions (from .skeleton). */
  motionFolders: string[];
  skeletonName: string;
  meshNames: string[];
  missing: string[];
  /** Last Light / Redux, chunk 0x22: the character's face animations instead of the generic ones (face_idle_0 → face_idle_miller). */
  faceMotions?: Array<[string, string]>;
  /** Chunk 0x20: presets (wet, bloody, character heads). */
  presets?: MetroPreset[];
  /** Last Light / Redux: skeleton attachment points (loc_ammo_rifle…); parent is a bone or a locator. */
  locators?: MetroBone[];
}

/**
 * Parse .model/.mesh; for a skinned model read .mesh and .skeleton via read(path relative to meshes/, with extension).
 */
/**
 * Cloth (meshes/softbodies/*.model + .sftmdl_pc): the .model has only the header and chunk 2 (texture, shader, material);
 * the shape is in .sftmdl_pc: u8 1, u32, u32, u32 crc (as in the .model header), simulation parameters, then u32 index count,
 * u32 vertex count, u32 vertex size (36), u16 indices, vertices [f32 ×3 position, D3DCOLOR normal, 4 bytes, f32 ×3, s16 ×2 UV / 2048],
 * then the cloth constraints (not needed). The rest shape is shown.
 */
export function parseMetroSoftbody(u: Uint8Array, texture: string, shader: string, material: string): MetroPart | null {
  const d = dvOf(u);
  for (let p = 13; p + 12 <= Math.min(u.length, 96); p++) {
    const ni = d.getUint32(p, true), nv = d.getUint32(p + 4, true), vs = d.getUint32(p + 8, true);
    if (vs !== 36 || !ni || ni % 3 || !nv || nv > 65535 || p + 12 + ni * 2 + nv * 36 > u.length) continue;
    const ib = p + 12, vb = ib + ni * 2, part: MetroPart = { texture, shader, material, pos: [], nor: [], uv: [], idx: [] };
    let ok = true;
    for (let i = 0; i < ni; i++) { const v = d.getUint16(ib + i * 2, true); if (v >= nv) { ok = false; break; } part.idx.push(v); }
    if (!ok) continue;
    for (let i = 0; i < nv; i++) {
      const o = vb + i * 36;
      part.pos.push(d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true));
      nrm(d, o + 12, part.nor);
      part.uv.push(d.getInt16(o + 32, true) / 2048, d.getInt16(o + 34, true) / 2048);
    }
    return part;
  }
  return null;
}

/** self: the model's path relative to meshes/ without extension (for the cloth shape in .sftmdl_pc). */
export async function readMetroModel(u: Uint8Array, read: (rel: string) => Promise<Uint8Array | null>, self?: string): Promise<MetroModelData> {
  const top = metroChunks(u), res: MetroModelData = { parts: [], bones: null, skeletonCrc: 0, motionFolders: [], skeletonName: '', meshNames: [], missing: [] };
  const m9 = top.find((c) => c.id === 9);
  if (m9) res.parts.push(...parseMetroMeshes(m9.data));
  // Last Light / Redux: 0x0f = LODs (0, 1, 2…), each a model in its chunk 0; the skeleton is embedded (0x18)
  const lods = top.find((c) => c.id === 0x0f);
  if (lods && !res.parts.length) {
    const lod0 = metroChunks(lods.data)[0], inner = lod0 ? metroChunks(lod0.data).find((c) => c.id === 0) : undefined;
    if (inner) {
      const sub = await readMetroModel(inner.data, read);
      res.parts.push(...sub.parts); res.missing.push(...sub.missing); res.meshNames.push(...sub.meshNames);
      if (sub.bones && !res.bones) { res.bones = sub.bones; res.skeletonCrc = sub.skeletonCrc; res.motionFolders = sub.motionFolders; res.locators = sub.locators; }
      if (sub.faceMotions && !res.faceMotions) res.faceMotions = sub.faceMotions;
    }
  }
  const emb = top.find((c) => c.id === 0x18);
  if (emb && !res.bones) {
    try { const info = parseMetroEmbeddedSkeleton(emb.data); res.bones = info.bones; res.skeletonCrc = info.crc; res.motionFolders = info.motionFolders; res.skeletonName = 'встроенный'; if (info.locators.length) res.locators = info.locators; }
    catch (e) { res.missing.push(`скелет: ${(e as Error).message}`); }
  }
  // cloth: only a header and chunk 2 in the .model, the shape in .sftmdl_pc next to it
  const c2 = top.find((c) => c.id === 2);
  if (!res.parts.length && c2 && !top.some((c) => c.id === 0x0f || c.id === 0x10 || c.id === 0x14) && self) {
    const [texture = '', shader = '', material = ''] = cstrs(c2.data), sb = await read(self + '.sftmdl_pc');
    const part = sb ? parseMetroSoftbody(sb, texture, shader, material) : null;
    if (part) res.parts.push(part); else res.missing.push(self + '.sftmdl_pc');
  }
  const pre = top.find((c) => c.id === 0x20);
  if (pre) { const list = parseMetroPresets(pre.data); if (list.length) res.presets = list; }
  const face = top.find((c) => c.id === 0x22);
  if (face && face.data.length > 2) {
    // u16 pair count, then pairs "generic name\0character's name\0"
    const n = dvOf(face.data).getUint16(0, true), list = cstrs(face.data.subarray(2)), pairs: Array<[string, string]> = [];
    for (let i = 0; i < n && 2 * i + 1 < list.length; i++) pairs.push([list[2 * i]!.toLowerCase(), list[2 * i + 1]!.toLowerCase()]);
    if (pairs.length) res.faceMotions = pairs;
  }
  const sk = top.find((c) => c.id === 0x14), names = top.find((c) => c.id === 0x10);
  if (sk) res.skeletonName = cstrs(sk.data)[0] ?? '';
  if (names && names.data.length > 4) {
    const lods = cstrs(names.data.subarray(4)), lod0 = lods.find((s) => s) ?? '';
    res.meshNames = lod0.split(',').map((s) => s.trim()).filter(Boolean);
    for (const nm of res.meshNames) {
      const rel = nm.toLowerCase().replace(/\\/g, '/') + '.mesh', mu = await read(rel);
      if (!mu) { res.missing.push(rel); continue; }
      const c9 = metroChunks(mu).find((c) => c.id === 9);
      if (c9) res.parts.push(...parseMetroMeshes(c9.data));
    }
  }
  if (res.skeletonName && !res.bones) {
    const rel = res.skeletonName.toLowerCase().replace(/\\/g, '/') + '.skeleton', su = await read(rel);
    if (su) { const info = parseMetroSkeletonInfo(su); res.bones = info.bones; res.skeletonCrc = info.crc; res.motionFolders = info.motionFolders; }
    else {
      // Last Light / Redux: the skeleton is in a .skeleton.bin
      const sb = await read(rel + '.bin');
      if (!sb) res.missing.push(rel);
      else {
        try { const info = parseMetroSkeletonBin(sb); res.bones = info.bones; res.skeletonCrc = info.crc; res.motionFolders = info.motionFolders; if (info.locators.length) res.locators = info.locators; }
        catch (e) { res.missing.push(`${rel}.bin: ${(e as Error).message}`); }
      }
    }
  }
  return res;
}

/** Bones in "parent before child" order (alphabetical in the file) and the old -> new index permutation. */
function topoOrder(bones: MetroBone[]): { sorted: MetroBone[]; remap: number[] } {
  const index = new Map(bones.map((b, i) => [b.name, i])), seen = new Uint8Array(bones.length), order: number[] = [];
  const visit = (i: number, depth = 0) => {
    if (seen[i]) return;
    seen[i] = 1;
    const p = index.get(bones[i]!.parent);
    if (p !== undefined && depth < 256) visit(p, depth + 1);
    order.push(i);
  };
  bones.forEach((_, i) => visit(i));
  const remap = new Array<number>(bones.length);
  order.forEach((old, nw) => { remap[old] = nw; });
  return { sorted: order.map((i) => bones[i]!), remap };
}

export function metroModelFromData(d: MetroModelData, name: string, presetName?: string): Model {
  const skinned = !!d.bones && d.parts.some((p) => p.bones);
  const topo = skinned ? topoOrder(d.bones!) : null;
  const preset = d.presets?.find((x) => x.name.toLowerCase() === presetName?.toLowerCase());
  const meshes = partsToMeshes(applyMetroPreset(d.parts, preset), skinned);
  if (topo) for (const m of meshes) if (m.skinned) for (let i = 0; i < m.bone.length; i++) m.bone[i] = topo.remap[m.bone[i]!] ?? 0;
  if (!meshes.length) throw new Error(`В модели 4A нет геометрии${d.missing.length ? ` (не найдены: ${d.missing.join(', ')})` : ''}`);
  const sk = topo ? new NodeSkeleton(skeletonNodes(topo.sorted)) : null;
  const tris = meshes.reduce((a, m) => a + m.indices.length / 3, 0);
  const info = [
    `Модель 4A: ${name}`,
    `Мешей ${meshes.length}, вершин ${meshes.reduce((a, m) => a + m.vertexCount, 0)}, треугольников ${tris}`,
    ...(d.skeletonName ? [`Скелет ${d.skeletonName}: костей ${d.bones?.length ?? 0}`] : []),
    ...(d.meshNames.length ? [`Части: ${d.meshNames.join(', ')}`] : []),
    ...(d.missing.length ? [`Не найдены: ${d.missing.join(', ')} — откройте content.vfi или папку content`] : []),
  ];
  const model: Model = { meshes, skeleton: sk, motions: [], bounds: sk ? skinnedBounds(sk, meshes) : boundsOf(meshes), flipZ: true, info };
  if (d.presets?.length) {
    model.options = [{ id: 'preset', label: 'Вариант', value: preset?.name ?? '', values: [{ id: '', label: 'основной' }, ...d.presets.map((x) => ({ id: x.name, label: x.name }))] }];
    info.push(`Вариантов: ${d.presets.length}${preset ? `, показан ${preset.name}` : ''}`);
  }
  if (topo) {
    const remap = (b: number) => topo.remap[b] ?? -1;
    const rest = (b: number) => {
      const bn = d.bones![b];
      if (!bn?.q) return null;
      const [x, y, z, w] = bn.q as [number, number, number, number], l = Math.hypot(x, y, z, w) || 1;
      return { t: bn.pos, q: [w / l, -x / l, -y / l, -z / l] };
    };
    const checkCrc = (crc: number) => {
      if (d.skeletonCrc && crc !== d.skeletonCrc) throw new Error(`анимация для другого скелета (crc ${crc.toString(16)}, нужен ${d.skeletonCrc.toString(16)})`);
    };
    // Last Light / Redux .m2 (with the .m3 block from the archive, if there is one)
    const loadM2 = (u: Uint8Array, m3: Uint8Array | null, name: string): NodeMotion => {
      checkCrc(metroM2Header(u).skeletonCrc);
      return parseMetroM2(u, name, { remap, rest, m3 });
    };
    // face bones: everything below bip01_head (the head itself turns with the body)
    const face = faceBones(sk!);
    const faceOnly = (m: NodeMotion): NodeMotion => {
      if (!face.size || !isMetroFaceMotion(m.name)) return m;
      for (const b of [...m.chan.keys()]) if (!face.has(b)) m.chan.delete(b);
      m.asLayer = () => ({ mask: face });
      return m;
    };
    model.meta = {
      metroSkeletonCrc: d.skeletonCrc, metroMotionFolders: d.motionFolders, metroFaceMotions: d.faceMotions ?? [],
      metroLoadM2: (u: Uint8Array, m3: Uint8Array | null, nm: string) => faceOnly(loadM2(u, m3, nm)), metroFaceOnly: faceOnly, metroFaceBones: face,
    };
    model.loadMotions = async (file) => {
      const u = new Uint8Array(await file.arrayBuffer());
      if (isMetroM2(u)) return [faceOnly(loadM2(u, null, file.name.replace(/\.m2$/i, '')))];
      const h = metroMotionHeader(u);
      checkCrc(h.skeletonCrc);
      return [faceOnly(parseMetroMotion(u, file.name.replace(/\.motion$/i, ''), remap))];
    };
  }
  return model;
}

/** Bones below bip01_head (face: eyelids, eyes, jaw, lips): face animations change only them. */
function faceBones(sk: NodeSkeleton): Set<number> {
  const out = new Set<number>(), head = sk.nodes.findIndex((n) => n.name.toLowerCase() === 'bip01_head');
  if (head < 0) return out;
  sk.nodes.forEach((_, i) => { for (let k = sk.nodes[i]!.parent, g = 0; k >= 0 && g < 256; k = sk.nodes[k]!.parent, g++) if (k === head) { out.add(i); break; } });
  return out;
}

/** Face animation by name: face_*, woman_face_*, kid_face_*, delta_eyes_* (the game plays them on the head). */
export function isMetroFaceMotion(name: string): boolean {
  return /^(?:[a-z]+_)?face_|^delta_eyes/i.test(name.slice(name.lastIndexOf('/') + 1));
}

/**
 * Skeleton animations from the archive: motions/<folder from .skeleton>/**.motion|.m2 (Last Light: with the .m3 alongside).
 * The list is long (~4000 for humans), so animations are loaded on selection (Motion.load). Face animations (face_*) are also a layer
 * over body animations; by default the character's base face (chunk 0x22: face_idle_0 → face_idle_<character>).
 */
export function listMetroMotions(model: Model, archive: Archive, root: string): NodeMotion[] {
  const folders = (model.meta?.metroMotionFolders as string[] | undefined) ?? [];
  if (!folders.length || !model.loadMotions) return [];
  const prefixes = folders.map((f) => `${root}motions/${f.replace(/\/+$/, '')}/`), out: NodeMotion[] = [];
  const loadM2 = model.meta?.metroLoadM2 as ((u: Uint8Array, m3: Uint8Array | null, name: string) => NodeMotion) | undefined;
  const faceMap = new Map((model.meta?.metroFaceMotions as Array<[string, string]> | undefined) ?? []);
  const faceBoneSet = model.meta?.metroFaceBones as Set<number> | undefined;
  type Entry = (typeof archive.entries)[number];
  const m3 = new Map<string, Entry>(), byBase = new Map<string, Entry>();
  for (const e of archive.entries) {
    if (e.path.endsWith('.m3')) m3.set(e.path.slice(0, -3), e);
    else if (prefixes.some((x) => e.path.startsWith(x))) byBase.set(e.path.slice(e.path.lastIndexOf('/') + 1), e);
  }
  const load = async (e: Entry, ext: string, name: string): Promise<NodeMotion> => {
    if (ext === '.m2' && loadM2) {
      const full = m3.get(e.path.slice(0, -3));
      const u = new Uint8Array(await archive.fileOf(e).arrayBuffer());
      const b = full ? new Uint8Array(await archive.fileOf(full).arrayBuffer()) : null;
      return loadM2(u, b, name);
    }
    const r = (await model.loadMotions!(archive.fileOf(e)))[0] as NodeMotion;
    r.name = name;
    return r;
  };
  const pool: NodeMotion[] = [];
  for (const e of archive.entries) {
    const ext = e.path.endsWith('.motion') ? '.motion' : e.path.endsWith('.m2') ? '.m2' : '';
    if (!ext) continue;
    const pre = prefixes.find((x) => e.path.startsWith(x));
    if (!pre) continue;
    const name = e.path.slice(pre.length, -ext.length);
    const item = { kind: 'node', name, tps: 30, chan: new Map(), duration: 0, load: () => load(e, ext, name) } as NodeMotion;
    out.push(item);
    if (faceBoneSet?.size && isMetroFaceMotion(name)) {
      // as a layer: the character's own version of a generic face animation, if the model names one
      const base = name.slice(name.lastIndexOf('/') + 1), own = faceMap.get(base), oe = own ? byBase.get(own + ext) : undefined;
      pool.push({ kind: 'node', name, tps: 30, chan: new Map(), duration: 0, asLayer: () => ({ mask: faceBoneSet }), load: () => (oe ? load(oe, ext, name) : load(e, ext, name)) } as NodeMotion);
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  if (pool.length) {
    pool.sort((a, b) => a.name.localeCompare(b.name));
    const auto = pool.find((p) => p.name.endsWith('face_idle_0'))?.name;
    for (const m of out) {
      if (isMetroFaceMotion(m.name)) continue;
      m.layerPool = pool;
      if (auto) m.layerAuto = [auto];
      const ld = m.load!;
      m.load = async () => { const r = (await ld()) as NodeMotion; r.layerPool = m.layerPool; r.layerAuto = m.layerAuto; return r; };
    }
  }
  return out;
}

export async function loadMetroModel(main: VFile, ctx: LoadContext): Promise<Model> {
  const root = meshesRoot(main.path ?? '');
  const read = async (rel: string) => {
    const full = await ctx.readPath(root + rel);
    if (full) return full;
    const sib = await ctx.sibling(rel.split('/').pop()!);
    return sib ? new Uint8Array(sib) : null;
  };
  const self = (main.path ?? main.name).toLowerCase().replace(/\\/g, '/').slice(root.length).replace(/\.model$/, '');
  const d = await readMetroModel(new Uint8Array(await main.arrayBuffer()), read, self);
  return metroModelFromData(d, main.path ?? main.name, ctx.options?.preset);
}
