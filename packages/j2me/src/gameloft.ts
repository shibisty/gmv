// Gameloft 3D engine of 2006–2007 (Asphalt 3: Street Rules, Nitro Street Racing): resources in packs, meshes for M3G
// built by the game's code. Read from the game's own loader (decompiled classes): little-endian.
//   pack: u16 count, count × u32 offsets (from the end of the table), entry i = [off[i], off[i+1])
//   mesh: u16 vertices, u8 flags; per vertex x y z (int16 when flag 1 / 2 / 4, else int8; x and z negated),
//         u v (uint16 when flag 8 / 16, else uint8 / 2); u16 strips + lengths (u16 when flag 32, else u8);
//         u16 indices + indices (u16 when flag 64, else u8) — TriangleStripArray(indices, lengths);
//         texture coordinates × 1/256. The texture of a mesh is chosen in code, so meshes come without one.
import { boundsOf, computeNormals } from '@gmvjs/core/geometry';
import type { DecodedImage, Mesh, Model } from '@gmvjs/core/types';
import type { StaticValue } from './classfile';

/** A loose resource as the engine reads it: `res/*.tex` and `res/*.png` carry a u16 length in front. */
export function glResource(u8: Uint8Array): Uint8Array {
  return u8.length > 2 && (u8[0]! | (u8[1]! << 8)) === u8.length - 2 ? u8.subarray(2) : u8;
}

/** Entries of a pack, or null when the bytes are not one. */
export function readGlPack(u8: Uint8Array): Array<{ offset: number; size: number }> | null {
  if (u8.length < 6) return null;
  const n = u8[0]! | (u8[1]! << 8);
  const base = 2 + 4 * n;
  if (n < 2 || base > u8.length) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const offs: number[] = [];
  for (let i = 0; i < n; i++) offs.push(dv.getUint32(2 + 4 * i, true));
  if (offs[0] !== 0 || base + offs[n - 1]! > u8.length) return null;
  const out: Array<{ offset: number; size: number }> = [];
  for (let i = 0; i < n - 1; i++) {
    if (offs[i + 1]! < offs[i]!) return null;
    out.push({ offset: base + offs[i]!, size: offs[i + 1]! - offs[i]! });
  }
  return out;
}

export interface GlMesh { pos: Float32Array; uv: Float32Array; indices: number[] }

/** A mesh entry; null unless it is read to its last byte (so other entries of a pack are not taken for meshes). */
export function readGlMesh(b: Uint8Array): GlMesh | null {
  if (b.length < 7) return null;
  const nv = b[0]! | (b[1]! << 8), fl = b[2]!;
  if (!nv) return null;
  let p = 3;
  const sz = (bit: number) => (fl & bit ? 2 : 1);
  if (3 + nv * (sz(1) + sz(2) + sz(4) + sz(8) + sz(16)) + 4 > b.length) return null;
  const s16 = (o: number) => ((b[o]! | (b[o + 1]! << 8)) << 16) >> 16;
  const comp = (bit: number) => { if (fl & bit) { const v = s16(p); p += 2; return v; } return (b[p++]! << 24) >> 24; };
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  for (let v = 0; v < nv; v++) {
    pos[v * 3] = -comp(1); pos[v * 3 + 1] = comp(2); pos[v * 3 + 2] = -comp(4);
    for (let k = 0; k < 2; k++) {
      const bit = k ? 16 : 8;
      uv[v * 2 + k] = fl & bit ? (b[p]! | (b[p + 1]! << 8)) / 256 : ((b[p]! >> 1) << 1) / 256;
      p += fl & bit ? 2 : 1;
    }
  }
  const list = (wide: boolean) => {
    if (p + 2 > b.length) return null;
    const n = b[p]! | (b[p + 1]! << 8); p += 2;
    if (p + n * (wide ? 2 : 1) > b.length) return null;
    const out: number[] = [];
    for (let i = 0; i < n; i++) { out.push(wide ? b[p]! | (b[p + 1]! << 8) : b[p]!); p += wide ? 2 : 1; }
    return out;
  };
  const lens = list(!!(fl & 32)), idx = list(!!(fl & 64));
  if (!lens || !idx || p !== b.length || lens.reduce((s, x) => s + x, 0) !== idx.length || idx.some((i) => i >= nv)) return null;
  const indices: number[] = [];
  let o = 0;
  for (const len of lens) {
    for (let k = 0; k + 2 < len; k++) {
      const a = idx[o + k]!, c = idx[o + k + 1]!, d = idx[o + k + 2]!;
      if (a === c || c === d || a === d) continue;
      if (k & 1) indices.push(c, a, d); else indices.push(a, c, d);
    }
    o += len;
  }
  return indices.length ? { pos, uv, indices } : null;
}

/** Meshes of a pack (`offset:size` of each entry that reads as a mesh), or [] when it holds none. */
export function findGlMeshes(u8: Uint8Array): Array<{ offset: number; size: number }> {
  const entries = readGlPack(u8);
  if (!entries) return [];
  return entries.filter((e) => e.size >= 7 && readGlMesh(u8.subarray(e.offset, e.offset + e.size)));
}

/** One mesh as a model (without a texture: a light grey colour). */
export function glMeshModel(m: GlMesh, label: string, texture?: { name: string; image: DecodedImage } | null): Model {
  const n = m.pos.length / 3;
  const mesh: Mesh = {
    name: label, texture: texture ? `gameloft:${texture.name}` : '', ...(texture ? { image: texture.image } : {}), vertexCount: n, pos: m.pos, nor: computeNormals(m.pos, m.indices), uv: m.uv,
    bone: new Float32Array(n * 4), weight: new Float32Array(n * 4).map((_, k) => (k % 4 ? 0 : 1)),
    indices: n > 65535 ? Uint32Array.from(m.indices) : Uint16Array.from(m.indices), skinned: false, ...(texture ? { alphaTest: true } : { color: [0.75, 0.75, 0.75] }),
  };
  return { meshes: [mesh], skeleton: null, motions: [], bounds: boundsOf([mesh]), defaultZUp: false, cameraYaw: 0, info: [] };
}

/**
 * Texture of each mesh, from the game's static tables: a String[] of texture names (most of them `res/<name>.tex`
 * or `.png` in the jar) and a short[][] indexed by mesh number whose first value is the texture number (≥ 1000: a
 * colour, < 0: none). Returns mesh number → the texture's path.
 */
export function glTextureTable(statics: ReadonlyArray<Map<string, StaticValue>>, exists: (path: string) => boolean, meshIds: readonly number[]): Map<number, string> {
  const file = (x: string) => [`res/${x}.tex`, `res/${x}.png`].find(exists);
  let names: string[] | null = null, best = 0;
  for (const m of statics) for (const v of m.values()) {
    if (!Array.isArray(v) || !v.length || typeof v.find((x) => x !== null) !== 'string') continue;
    const hits = v.filter((x) => typeof x === 'string' && file(x)).length;
    if (hits > best && hits >= v.length / 2) { best = hits; names = v as string[]; }
  }
  const out = new Map<number, string>();
  if (!names || !meshIds.length) return out;
  const maxId = Math.max(...meshIds);
  let table: StaticValue[] | null = null, score = 0;
  for (const m of statics) for (const v of m.values()) {
    if (!Array.isArray(v) || v.length <= maxId) continue;
    let s = 0;
    for (const id of meshIds) { const row = v[id]; if (Array.isArray(row) && typeof row[0] === 'number' && row[0] >= 0 && row[0] < names.length) s++; }
    if (s > score) { score = s; table = v; }
  }
  if (!table || score < meshIds.length / 2) return out;
  for (const id of meshIds) {
    const row = table[id];
    if (!Array.isArray(row)) continue;
    const t = row[0] as number, name = names[t];
    const f = t >= 0 && t < 1000 && typeof name === 'string' ? file(name) : undefined;
    if (f) out.set(id, f);
  }
  return out;
}

/** Gameloft files of 2008 (K.O. Fighters, Midnight Pool 2): u32 packed size, then an LZMA-alone stream. */
export function isGlLzma(u8: Uint8Array): boolean {
  return u8.length > 17 && (u8[0]! | (u8[1]! << 8) | (u8[2]! << 16) | (u8[3]! << 24)) === u8.length - 4 && isLzmaAlone(u8, 4);
}

/** An LZMA-alone header at `p`: properties byte, a power-of-two dictionary, an unpacked size below 64 MB. */
export function isLzmaAlone(u8: Uint8Array, p = 0): boolean {
  if (u8.length < p + 18 || u8[p]! >= 225) return false;
  const dict = (u8[p + 1]! | (u8[p + 2]! << 8) | (u8[p + 3]! << 16) | (u8[p + 4]! << 24)) >>> 0;
  const size = (u8[p + 5]! | (u8[p + 6]! << 8) | (u8[p + 7]! << 16) | (u8[p + 8]! << 24)) >>> 0;
  return dict >= 4096 && (dict & (dict - 1)) === 0 && u8[p + 9] === 0 && u8[p + 10] === 0 && u8[p + 11] === 0 && u8[p + 12] === 0 && size > 0 && size < 64 << 20 && u8[p + 13] === 0;
}

export interface KoMesh extends GlMesh { texture: number }

/**
 * Mesh of the 2008 engine (K.O. Fighters, Midnight Pool 2): u16 texture (≥ 1000: a colour), float3 offset, float
 * scale, u16 vertices × s16 x y z (position = v · scale + offset; y and z swapped, z negated), float3 + float scale of
 * texture coordinates (×1000, then × 1/1000), u16 count × s16 u v, u16 indices, u16 strip lengths. Skinned figures
 * have bones after it.
 */
export function readKoMesh(b: Uint8Array): KoMesh | null {
  if (b.length < 44) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 0;
  const ok = (n: number) => p + n <= b.length;
  const u16 = () => { const v = dv.getUint16(p, true); p += 2; return v; };
  const s16 = () => { const v = dv.getInt16(p, true); p += 2; return v; };
  const f32 = () => { const v = dv.getFloat32(p, true); p += 4; return v; };
  const texture = u16();
  const o = [f32(), f32(), f32()], f = f32();
  const nv = u16();
  if (!nv || !ok(nv * 6 + 18) || ![...o, f].every(Number.isFinite)) return null;
  const pos = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) { const x = s16(), y = s16(), z = s16(); pos[v * 3] = x * f + o[0]!; pos[v * 3 + 1] = z * f + o[2]!; pos[v * 3 + 2] = -(y * f + o[1]!); }
  const uo = [f32(), f32(), f32()], uf = f32();
  const nt = u16();
  if (nt !== nv || !ok(nt * 4 + 2) || ![...uo, uf].every(Number.isFinite)) return null;
  const uv = new Float32Array(nv * 2);
  for (let v = 0; v < nv; v++) { uv[v * 2] = s16() * uf + uo[0]!; uv[v * 2 + 1] = s16() * uf + uo[1]!; }
  const ni = u16();
  if (!ok(ni * 2 + 2)) return null;
  const idx: number[] = [];
  for (let i = 0; i < ni; i++) idx.push(u16());
  const ns = u16();
  if (!ok(ns * 2)) return null;
  const lens: number[] = [];
  for (let i = 0; i < ns; i++) lens.push(u16());
  if (lens.reduce((s, x) => s + x, 0) !== ni || idx.some((i) => i >= nv)) return null;
  const indices = stripsToTriangles(idx, lens);
  return indices.length ? { pos, uv, indices, texture } : null;
}

function stripsToTriangles(idx: number[], lens: number[]): number[] {
  const out: number[] = [];
  let o = 0;
  for (const len of lens) {
    for (let k = 0; k + 2 < len; k++) {
      const a = idx[o + k]!, c = idx[o + k + 1]!, d = idx[o + k + 2]!;
      if (a === c || c === d || a === d) continue;
      if (k & 1) out.push(c, a, d); else out.push(a, c, d);
    }
    o += len;
  }
  return out;
}

/** Meshes of a pack in either engine's format. */
export function findPackMeshes(u8: Uint8Array): Array<{ offset: number; size: number }> {
  const entries = readGlPack(u8);
  if (!entries) return [];
  return entries.filter((e) => e.size >= 7 && (readGlMesh(u8.subarray(e.offset, e.offset + e.size)) || readKoMesh(u8.subarray(e.offset, e.offset + e.size))));
}

/**
 * Packs of DogZ 3D (2007): u32 count, count × u32 end offsets, entries; a pack may go on in files named
 * `<name>1`, `<name>2`… (the loader opens the next one when an entry lies past the end).
 */
export function readGlPack32(u8: Uint8Array): Array<{ offset: number; size: number }> | null {
  if (u8.length < 8) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const n = dv.getUint32(0, true), base = 4 * (n + 1);
  if (n < 1 || n > 20000 || base > u8.length) return null;
  const out: Array<{ offset: number; size: number }> = [];
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const end = dv.getUint32(4 + 4 * i, true);
    if (end < prev || base + end > u8.length) return null;
    out.push({ offset: base + prev, size: end - prev });
    prev = end;
  }
  return out;
}

export interface DogMesh extends GlMesh { texture: number }

/**
 * DogZ 3D mesh: u16, u16 skinned, u32 id, u32 texture (sprite number in the texture pack), u16 vertices, u16
 * indices, s16 x y z (× 1/256), s16 u v (v flipped: 256 − v; × 1/256), u16 indices (triangles), skinned: s16 × 2
 * and u8 × 2 per vertex. Read only when the sizes add up to the entry.
 */
export function readDogMesh(b: Uint8Array): DogMesh | null {
  if (b.length < 16) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const skinned = dv.getUint16(2, true), texture = dv.getUint32(8, true), nv = dv.getUint16(12, true), ni = dv.getUint16(14, true);
  if (!nv || !ni || ni % 3 || 16 + nv * 10 + ni * 2 + (skinned ? nv * 6 : 0) !== b.length) return null;
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  let p = 16;
  for (let i = 0; i < nv * 3; i++, p += 2) pos[i] = dv.getInt16(p, true) / 256;
  for (let v = 0; v < nv; v++, p += 4) { uv[v * 2] = dv.getInt16(p, true) / 256; uv[v * 2 + 1] = (256 - dv.getInt16(p + 2, true)) / 256; }
  const indices: number[] = [];
  for (let i = 0; i < ni; i++, p += 2) { const x = dv.getUint16(p, true); if (x >= nv) return null; indices.push(x); }
  return { pos, uv, indices, texture };
}

/** ASprite entries of a pack (by the 0x03DF version in front). */
export function isASpriteEntry(b: Uint8Array): boolean {
  return b.length > 10 && b[0] === 0xdf && b[1] === 0x03;
}
