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
