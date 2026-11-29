// Mascot Capsule V3 (HI Corporation; Sony Ericsson, Samsung, Motorola…): .mbac figures, .mtra action tables and
// 8-bit .bmp textures. Layout as read by the open micro3d implementation of J2ME Loader (Apache-2.0,
// ru.woesss.j2me.micro3d.Loader / Action): little-endian, bit-packed sections (LSB first), fixed point 1/4096.
// Bones own consecutive vertex ranges; bone world = parent world · bone matrix (· action matrix when animated).
import { computeNormals, skinnedBounds } from '@gmvjs/core/geometry';
import { matToTRS } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { DecodedImage, Mesh, Model, NodeChannel, NodeMotion } from '@gmvjs/core/types';
import { isM3G } from './m3g';

/**
 * Fishlabs (Galaxy on Fire, Motoraver, Robot Alliance, V-Rally 3D, Deep, Gladiator…) store .mbac / .mtra / .bmp / .m3g with the first k bytes
 * swapped with the mirrored last k (k from the file size, as their resource loader computes it). Not a cipher:
 * the same swap restores the file.
 */
export function unscramble(u8: Uint8Array): Uint8Array {
  const n = u8.length, a = u8.slice();
  const k = n < 100 ? 10 + (n % 10) : n < 200 ? 50 + (n % 20) : n < 300 ? 80 + (n % 20) : 100 + (n % 50);
  // the game swaps a[i] ↔ a[n-1-i] for every i < k: when k passes the middle the inner pairs are swapped back
  for (let i = 0; i < Math.min(k, n); i++) { const t = a[i]!; a[i] = a[n - 1 - i]!; a[n - 1 - i] = t; }
  return a;
}
const known = (h: Uint8Array) => (h[0] === 0x4d && (h[1] === 0x42 || h[1] === 0x54) && h[3] === 0) || (h[0] === 0x42 && h[1] === 0x4d) || isM3G(h) || (h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47);
/** The file as the game loads it: unscrambled when it is a scrambled Mascot / BMP / M3G / PNG resource. */
export function mascotBytes(u8: Uint8Array): { data: Uint8Array; scrambled: boolean } {
  if (known(u8) || u8.length < 20) return { data: u8, scrambled: false };
  const u = unscramble(u8);
  if (known(u)) return { data: u, scrambled: true };
  const s = swap40(u8);
  return known(s) ? { data: s, scrambled: true } : { data: u8, scrambled: false };
}

/** HeroCraft (1916 Dogfight, Boats): the bytes of each pair among the first 40 are swapped (M3G, PNG). */
export function swap40(u8: Uint8Array): Uint8Array {
  const a = u8.slice();
  for (let i = 0; i + 1 < Math.min(40, a.length); i += 2) { a[i] = u8[i + 1]!; a[i + 1] = u8[i]!; }
  return a;
}

export const isMbac = (h: Uint8Array) => h.length >= 4 && h[0] === 0x4d && h[1] === 0x42 && h[2]! >= 2 && h[2]! <= 5 && h[3] === 0;
export const isMtra = (h: Uint8Array) => h.length >= 4 && h[0] === 0x4d && h[1] === 0x54 && h[2]! >= 2 && h[2]! <= 5 && h[3] === 0;

const POOL_NORMALS = [0, 0, 4096, 0, 0, -4096, 0, 0];
const SIZES = [8, 10, 13, 16];
export const POLY = { TRANSPARENT: 1, BLEND_HALF: 2, BLEND_ADD: 4, BLEND_SUB: 6, DOUBLE_FACE: 16, LIGHTING: 32, SPECULAR: 64 } as const;

class R {
  pos = 0; cache = 0; cached = 0;
  constructor(readonly u8: Uint8Array) {}
  ub() { if (this.pos >= this.u8.length) throw new Error('Mascot: файл обрезан'); return this.u8[this.pos++]!; }
  sb() { const v = this.ub(); return v > 127 ? v - 256 : v; }
  us() { return this.ub() | (this.ub() << 8); }
  ss() { const v = this.us(); return v > 32767 ? v - 65536 : v; }
  i32() { return (this.ub() | (this.ub() << 8) | (this.ub() << 16) | (this.ub() << 24)) | 0; }
  bits(n: number) {
    while (n > this.cached) { this.cache |= this.ub() << this.cached; this.cached += 8; }
    const r = this.cache & ((1 << n) - 1);
    this.cached -= n; this.cache >>>= n;
    return r;
  }
  sbits(n: number) { const v = this.bits(n); return (v << (32 - n)) >> (32 - n); }
  clear() { this.cache = 0; this.cached = 0; }
}

export interface MbacPoly {
  /** Texture index (textured polygons), -1 for coloured ones. */
  tex: number;
  /** 0 = always drawn; other patterns are switched by the game. */
  pattern: number;
  material: number;
  /** Triangle corners (quads are split into a,b,c and c,b,d). */
  idx: number[];
  /** Texture coordinates in texels, two per corner. */
  uv: number[];
  /** RGB of a coloured polygon. */
  color?: number[];
}
export interface MbacBone { count: number; parent: number; /** 3×4 row-major, rotation /4096, translation as is. */ m: number[] }
export interface Mbac { version: number; vertices: Int32Array; normals: Float32Array | null; polys: MbacPoly[]; bones: MbacBone[]; numTextures: number; numPatterns: number }

export function readMbac(u8: Uint8Array): Mbac {
  const r = new R(u8);
  if (r.ub() !== 0x4d || r.ub() !== 0x42) throw new Error('Не MBAC');
  const version = r.ub();
  if (r.ub() !== 0 || version < 2 || version > 5) throw new Error(`MBAC версии ${version} не поддержан`);
  let vf = 1, nf = 0, pf = 1, bf = 1;
  if (version > 3) { vf = r.ub(); nf = r.ub(); pf = r.ub(); bf = r.ub(); }
  if (bf !== 1) throw new Error(`MBAC: формат костей ${bf} не поддержан`);
  const numVertices = r.us(), polyT3 = r.us(), polyT4 = r.us(), numBones = r.us();
  let polyC3 = 0, polyC4 = 0, numTextures = 1, numPatterns = 1, numColors = 0;
  if (pf >= 3) { polyC3 = r.us(); polyC4 = r.us(); numTextures = r.us(); numPatterns = r.us(); numColors = r.us(); }
  if (numVertices > 21845 || numTextures > 16 || numPatterns > 33 || numColors > 256) throw new Error('MBAC: неверный заголовок');
  // patterns: per pattern, counts of coloured (tri, quad) and per texture textured (tri, quad) polygons
  const patterns: number[][][] = [];
  if (version === 5) for (let i = 0; i < numPatterns; i++) { const p: number[][] = []; for (let j = 0; j <= numTextures; j++) p.push([r.us(), r.us()]); patterns.push(p); }
  else patterns.push([[polyC3, polyC4], [polyT3, polyT4]]);

  const vertices = new Int32Array(numVertices * 3);
  if (vf === 1) for (let i = 0; i < vertices.length; i++) vertices[i] = r.ss();
  else if (vf === 2) {
    for (let p = 0; p < vertices.length;) {
      const chunk = r.bits(8), size = SIZES[chunk >> 6]!, count = (chunk & 0x3f) + 1;
      if (p + count * 3 > vertices.length) throw new Error('MBAC: лишние вершины');
      for (let i = 0; i < count * 3; i++) vertices[p++] = r.sbits(size);
    }
  } else throw new Error(`MBAC: формат вершин ${vf} не поддержан`);
  r.clear();
  let normals: Float32Array | null = null;
  if (nf) {
    normals = new Float32Array(numVertices * 3);
    for (let i = 0; i < numVertices; i++) {
      let x: number, y: number, z: number;
      if (nf === 1) { x = r.ss(); y = r.ss(); z = r.ss(); }
      else if (nf === 2) {
        x = r.bits(7);
        if (x === 64) {
          let t = r.bits(3);
          if (t > 5) throw new Error('MBAC: неверная нормаль');
          z = POOL_NORMALS[t++]!; y = POOL_NORMALS[t++]!; x = POOL_NORMALS[t]!;
        } else {
          x = (x << 25) >> 19;
          y = (r.bits(7) << 25) >> 19;
          const sign = r.bits(1), dq = 4096 * 4096 - x * x - y * y;
          z = dq > 0 ? Math.round(Math.sqrt(dq)) : 0;
          if (sign) z = -z;
        }
      } else throw new Error(`MBAC: формат нормалей ${nf} не поддержан`);
      normals[i * 3] = x / 4096; normals[i * 3 + 1] = y / 4096; normals[i * 3 + 2] = z / 4096;
    }
  }
  r.clear();
  const check = (...v: number[]) => { for (const x of v) if (x >= numVertices) throw new Error('MBAC: индекс вершины вне диапазона'); };
  const quad = (a: number, b: number, c: number, d: number) => [a, b, c, c, b, d];
  const quadUV = (u: number[]) => [u[0]!, u[1]!, u[2]!, u[3]!, u[4]!, u[5]!, u[4]!, u[5]!, u[2]!, u[3]!, u[6]!, u[7]!];
  const polysC: MbacPoly[] = [], polysT: MbacPoly[] = [];
  if (polyC3 + polyC4) {
    const matBits = r.ub(), idxBits = r.ub(), colorBits = r.ub(), colorIdBits = r.ub();
    r.ub();
    const colors: number[] = [];
    for (let i = 0; i < numColors * 3; i++) colors.push(r.bits(colorBits));
    for (let i = 0; i < polyC3 + polyC4; i++) {
      const material = r.bits(matBits) << 1, n = i < polyC3 ? 3 : 4, v: number[] = [];
      for (let k = 0; k < n; k++) v.push(r.bits(idxBits));
      check(...v);
      const ci = r.bits(colorIdBits) * 3;
      polysC.push({ tex: -1, pattern: 0, material, idx: n === 3 ? v : quad(v[0]!, v[1]!, v[2]!, v[3]!), uv: [], color: [colors[ci] ?? 255, colors[ci + 1] ?? 255, colors[ci + 2] ?? 255] });
    }
  }
  if (polyT3 + polyT4) {
    if (pf === 1) {
      for (let i = 0; i < polyT3 + polyT4; i++) {
        const material = r.us(), n = i < polyT3 ? 3 : 4, v: number[] = [];
        for (let k = 0; k < n; k++) v.push(r.us());
        check(...v);
        const uv: number[] = [];
        for (let k = 0; k < n * 2; k++) uv.push(r.ub());
        const mat = ((material & 4) << 2) | ((material & 2) >> 1);
        polysT.push({ tex: 0, pattern: 0, material: mat, idx: n === 3 ? v : quad(v[0]!, v[1]!, v[2]!, v[3]!), uv: n === 3 ? uv : quadUV(uv) });
      }
    } else {
      let matBits: number, idxBits: number, uvBits: number;
      if (pf === 2) { matBits = r.ub(); idxBits = r.ub(); uvBits = 7; }
      else if (pf === 3) { matBits = r.bits(8); idxBits = r.bits(8); uvBits = r.bits(8); r.bits(8); }
      else throw new Error(`MBAC: формат полигонов ${pf} не поддержан`);
      for (let i = 0; i < polyT3 + polyT4; i++) {
        const material = r.bits(matBits), n = i < polyT3 ? 3 : 4, v: number[] = [];
        for (let k = 0; k < n; k++) v.push(r.bits(idxBits));
        check(...v);
        const uv: number[] = [];
        for (let k = 0; k < n * 2; k++) uv.push(r.bits(uvBits));
        polysT.push({ tex: 0, pattern: 0, material, idx: n === 3 ? v : quad(v[0]!, v[1]!, v[2]!, v[3]!), uv: n === 3 ? uv : quadUV(uv) });
      }
    }
  }
  r.clear();
  // pattern and texture of every polygon: triangles first, then quads, in pattern order
  let c3 = 0, c4 = polyC3, t3 = 0, t4 = polyT3;
  patterns.forEach((pat, i) => {
    const p = i === 0 ? 0 : 1 << i;
    for (let k = 0; k < pat[0]![0]!; k++) if (polysC[c3]) polysC[c3++]!.pattern = p;
    for (let k = 0; k < pat[0]![1]!; k++) if (polysC[c4]) polysC[c4++]!.pattern = p;
    for (let j = 0; j < numTextures; j++) {
      const [n3, n4] = pat[j + 1] ?? [0, 0];
      for (let k = 0; k < n3!; k++) { const q = polysT[t3++]; if (q) { q.pattern = p; q.tex = j; } }
      for (let k = 0; k < n4!; k++) { const q = polysT[t4++]; if (q) { q.pattern = p; q.tex = j; } }
    }
  });
  const bones: MbacBone[] = [];
  let sum = 0;
  for (let i = 0; i < numBones; i++) {
    const count = r.us(), parent = r.ss();
    if (parent < -1 || parent >= numBones) throw new Error('MBAC: неверный родитель кости');
    const m: number[] = [];
    for (let k = 0; k < 12; k++) { const v = r.ss(); m.push(k % 4 === 3 ? v : v / 4096); }
    bones.push({ count, parent, m });
    sum += count;
  }
  if (sum !== numVertices) throw new Error(`MBAC: кости покрывают ${sum} вершин из ${numVertices}`);
  return { version, vertices, normals, polys: [...polysC, ...polysT], bones, numTextures, numPatterns };
}

interface Track { keys: number[]; values: number[][] }
export interface BoneAction { type: number; matrix?: number[]; translate?: Track; scale?: Track; rotate?: Track; roll?: Track }
export interface MtraAction { keyframes: number; bones: BoneAction[] }

export function readMtra(u8: Uint8Array): MtraAction[] {
  const r = new R(u8);
  if (r.ub() !== 0x4d || r.ub() !== 0x54) throw new Error('Не MTRA');
  const version = r.ub();
  if (r.ub() !== 0 || version < 2 || version > 5) throw new Error(`MTRA версии ${version} не поддержан`);
  const numActions = r.us(), numBones = r.us();
  for (let i = 0; i < 8; i++) r.us();
  r.i32();
  const track = (vec: (r: R) => number[]): Track => { const n = r.us(), t: Track = { keys: [], values: [] }; for (let i = 0; i < n; i++) { t.keys.push(r.us()); t.values.push(vec(r)); } return t; };
  const v3 = (s = 1) => (q: R) => [q.ss() * s, q.ss() * s, q.ss() * s];
  const rollV = (q: R) => [(q.ss() * Math.PI) / 2048];
  const actions: MtraAction[] = [];
  for (let a = 0; a < numActions; a++) {
    const keyframes = r.us(), bones: BoneAction[] = [];
    for (let b = 0; b < numBones; b++) {
      const type = r.ub();
      switch (type) {
        case 0: { const m: number[] = []; for (let k = 0; k < 12; k++) { const v = r.ss(); m.push(k % 4 === 3 ? v : v / 4096); } bones.push({ type, matrix: m }); break; }
        case 1: bones.push({ type }); break;
        case 2: bones.push({ type, translate: track(v3()), scale: track(v3(1 / 4096)), rotate: track(v3()), roll: track(rollV) }); break;
        case 3: { const t = [r.ss(), r.ss(), r.ss()], rot = track(v3()), roll = [(r.ss() * Math.PI) / 2048]; bones.push({ type, translate: { keys: [0], values: [t] }, rotate: rot, roll: { keys: [0], values: [roll] } }); break; }
        case 4: bones.push({ type, rotate: track(v3()), roll: track(rollV) }); break;
        case 5: bones.push({ type, rotate: track(v3()) }); break;
        case 6: bones.push({ type, translate: track(v3()), rotate: track(v3()), roll: track(rollV) }); break;
        default: throw new Error(`MTRA: тип анимации кости ${type} не поддержан`);
      }
    }
    if (version >= 5) { const n = r.us(); for (let i = 0; i < n; i++) { r.us(); r.i32(); } }
    actions.push({ keyframes, bones });
  }
  return actions;
}

const sample = (t: Track, f: number): number[] => {
  const max = t.keys.length - 1;
  if (max < 0) return [0, 0, 0];
  if (f >= t.keys[max]!) return t.values[max]!;
  for (let i = max - 1; i >= 0; i--) {
    const k = t.keys[i]!;
    if (k > f) continue;
    if (k === f) return t.values[i]!;
    const n = t.keys[i + 1]!, d = (f - k) / (n - k), a = t.values[i]!, b = t.values[i + 1]!;
    return a.map((v, j) => v + (b[j]! - v) * d);
  }
  return t.values[0]!;
};

/** Action matrix (3×4 row-major) of a bone at a frame — Action.Bone.setFrame. */
export function actionMatrix(b: BoneAction, frame: number): number[] {
  if (b.type === 0) return b.matrix!;
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  if (b.type === 1) return m;
  if (b.translate) { const t = b.type === 3 ? b.translate.values[0]! : sample(b.translate, frame); m[3] = t[0]!; m[7] = t[1]!; m[11] = t[2]!; }
  if (b.rotate) {
    // rotate to a new Z axis
    let [x, y, z] = sample(b.rotate, frame) as [number, number, number];
    const l = Math.hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    const xx = x * x, yy = y * y;
    if (xx > 0 || yy > 0) {
      const a = (1 - z) / (yy + xx), bb = a * -(x * y);
      m[0] = z + yy * a; m[1] = bb; m[2] = x; m[4] = bb; m[5] = z + xx * a; m[6] = y; m[8] = -x; m[9] = -y;
    } else { m[0] = 1; m[1] = 0; m[2] = 0; m[4] = 0; m[5] = z; m[6] = 0; m[8] = 0; m[9] = 0; }
    m[10] = z;
  }
  if (b.roll) {
    const a = b.type === 3 ? b.roll.values[0]![0]! : sample(b.roll, frame)[0]!, s = Math.sin(a), c = Math.cos(a);
    const [m00, m01, m10, m11, m20, m21] = [m[0]!, m[1]!, m[4]!, m[5]!, m[8]!, m[9]!];
    m[0] = m00 * c + m01 * s; m[1] = m01 * c - m00 * s; m[4] = m10 * c + m11 * s; m[5] = m11 * c - m10 * s; m[8] = m20 * c + m21 * s; m[9] = m21 * c - m20 * s;
  }
  if (b.type === 2 && b.scale) {
    const [sx, sy, sz] = sample(b.scale, frame) as [number, number, number];
    for (const row of [0, 4, 8]) { m[row] = m[row]! * sx; m[row + 1] = m[row + 1]! * sy; m[row + 2] = m[row + 2]! * sz; }
  }
  return m;
}

/** 8-bit BMP (core or v3 header, uncompressed): palette index 0 is transparent, as micro3d does. */
export interface Embedded { offset: number; size: number }

/**
 * Mascot figures, action tables and 8-bit BMPs packed into a game's own container (Namco, EA, Ubisoft, Hands-On,
 * Digital Chocolate…): candidates by magic, kept when they parse. An MBAC / MTRA runs to the next candidate.
 */
export function findMascot(u8: Uint8Array): { mbac: Embedded[]; mtra: Embedded[]; bmp: Embedded[] } {
  const marks: Array<{ offset: number; kind: 'mbac' | 'mtra' }> = [];
  for (let i = u8.indexOf(0x4d); i >= 0 && i + 4 <= u8.length; i = u8.indexOf(0x4d, i + 1))
    if (u8[i + 3] === 0 && u8[i + 2]! >= 2 && u8[i + 2]! <= 5 && (u8[i + 1] === 0x42 || u8[i + 1] === 0x54)) marks.push({ offset: i, kind: u8[i + 1] === 0x42 ? 'mbac' : 'mtra' });
  const bmp: Embedded[] = [];
  for (let i = u8.indexOf(0x42); i >= 0 && i + 54 <= u8.length; i = u8.indexOf(0x42, i + 1)) {
    if (u8[i + 1] !== 0x4d || u8[i + 14] !== 40 || u8[i + 28] !== 8 || u8[i + 30] !== 0) continue;
    const dv = new DataView(u8.buffer, u8.byteOffset + i, 54);
    const w = dv.getInt32(18, true), h = Math.abs(dv.getInt32(22, true)), raster = dv.getUint32(10, true);
    const size = raster + ((w + 3) & ~3) * h;
    if (w <= 0 || w > 1024 || h <= 0 || h > 1024 || raster < 54 || i + size > u8.length) continue;
    bmp.push({ offset: i, size });
    i += size - 1;
  }
  const mbac: Embedded[] = [], mtra: Embedded[] = [];
  for (const [k, m] of marks.entries()) {
    const end = marks[k + 1]?.offset ?? u8.length, part = u8.subarray(m.offset, end);
    try {
      if (m.kind === 'mbac') { const f = readMbac(part); if (f.polys.length && f.vertices.length) mbac.push({ offset: m.offset, size: part.length }); }
      else { const a = readMtra(part); if (a.length) mtra.push({ offset: m.offset, size: part.length }); }
    } catch { /* not a figure */ }
  }
  return { mbac, mtra, bmp };
}

export function readMascotBmp(u8: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8[0] !== 0x42 || u8[1] !== 0x4d) throw new Error('Не BMP');
  const raster = dv.getUint32(10, true), dib = dv.getUint32(14, true);
  let w: number, h: number, bpp: number, bottomUp = true;
  if (dib === 12) { w = dv.getUint16(18, true); h = dv.getUint16(20, true); bpp = dv.getUint16(24, true); }
  else { w = dv.getInt32(18, true); const hh = dv.getInt32(22, true); bottomUp = hh > 0; h = Math.abs(hh); bpp = dv.getUint16(28, true); if (dv.getUint32(30, true)) throw new Error('BMP со сжатием не поддержан'); }
  if (bpp !== 8) throw new Error(`BMP ${bpp} бит не поддержан (нужен 8-битный)`);
  const pal = 14 + dib, psz = dib === 12 ? 3 : 4, stride = (w + 3) & ~3, rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const src = raster + (bottomUp ? h - 1 - y : y) * stride;
    for (let x = 0; x < w; x++) {
      const i = u8[src + x] ?? 0, p = pal + i * psz, d = (y * w + x) * 4;
      rgba[d] = u8[p + 2]!; rgba[d + 1] = u8[p + 1]!; rgba[d + 2] = u8[p]!; rgba[d + 3] = i === 0 ? 0 : 255;
    }
  }
  return { width: w, height: h, rgba };
}

// ---- Model ----

/** 3×4 row-major → 4×4 column-major. */
const col4 = (m: number[]) => [m[0]!, m[4]!, m[8]!, 0, m[1]!, m[5]!, m[9]!, 0, m[2]!, m[6]!, m[10]!, 0, m[3]!, m[7]!, m[11]!, 1];
const mul34 = (a: number[], b: number[]) => {
  const o = new Array<number>(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4]! * b[c]! + a[r * 4 + 1]! * b[4 + c]! + a[r * 4 + 2]! * b[8 + c]! + (c === 3 ? a[r * 4 + 3]! : 0);
  }
  return o;
};

export const MASCOT_FPS = 15;

export interface MascotOpts {
  label?: string;
  /** Texture per texture index of the figure (the game binds them in code; the loader guesses by file names). */
  textures?: Array<{ name: string; image: DecodedImage } | null>;
  actions?: Array<{ name: string; actions: MtraAction[] }>;
}

export function mascotModel(f: Mbac, opts: MascotOpts = {}): Model {
  const nodes: SkeletonNode[] = f.bones.map((b, i) => ({ name: `кость ${i}`, parent: b.parent, local: col4(b.m), offset: null }));
  // vertex → bone (consecutive ranges)
  const owner = new Int32Array(f.vertices.length / 3);
  let v = 0;
  f.bones.forEach((b, i) => { for (let k = 0; k < b.count; k++) owner[v++] = i; });
  interface Batch { pos: number[]; nor: number[]; uv: number[]; bone: number[]; shade: number[]; poly: MbacPoly }
  const batches = new Map<string, Batch>();
  for (const p of f.polys) {
    const blend = p.material & 6;
    const key = `${p.tex}|${p.pattern}|${blend}|${p.material & POLY.TRANSPARENT}`;
    let b = batches.get(key);
    if (!b) { b = { pos: [], nor: [], uv: [], bone: [], shade: [], poly: p }; batches.set(key, b); }
    const tex = p.tex >= 0 ? opts.textures?.[p.tex] : null, tw = tex?.image.width ?? 256, th = tex?.image.height ?? 256;
    // Mascot triangles are clockwise: reverse to counter-clockwise
    for (let t = 0; t < p.idx.length; t += 3) for (const k of [0, 2, 1]) {
      const c = t + k, vi = p.idx[c]!;
      b.pos.push(f.vertices[vi * 3]!, f.vertices[vi * 3 + 1]!, f.vertices[vi * 3 + 2]!);
      if (f.normals) b.nor.push(f.normals[vi * 3]!, f.normals[vi * 3 + 1]!, f.normals[vi * 3 + 2]!);
      b.uv.push(p.uv.length ? (p.uv[c * 2]! + 0.5) / tw : 0, p.uv.length ? (p.uv[c * 2 + 1]! + 0.5) / th : 0);
      b.bone.push(owner[vi]!);
      if (p.color) b.shade.push(...p.color.map((x) => (x * 128 / 255) | 0), 128);
    }
  }
  const meshes: Mesh[] = [];
  let tris = 0;
  for (const b of batches.values()) {
    const n = b.pos.length / 3, p = b.poly, tex = p.tex >= 0 ? opts.textures?.[p.tex] : null;
    const pos = Float32Array.from(b.pos), idx = Uint32Array.from({ length: n }, (_, i) => i);
    const bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { bone[i * 4] = b.bone[i]!; weight[i * 4] = 1; }
    const blend = p.material & 6;
    tris += n / 3;
    meshes.push({
      name: `${opts.label ? opts.label + ' · ' : ''}${p.tex >= 0 ? `текстура ${p.tex}` : 'цвет'}${p.pattern ? ` · паттерн ${p.pattern}` : ''}${blend ? ` · смешивание ${blend}` : ''}`,
      texture: tex ? tex.name : '', ...(tex ? { image: tex.image } : {}),
      vertexCount: n, pos, nor: b.nor.length ? Float32Array.from(b.nor) : computeNormals(pos, Array.from(idx)), uv: Float32Array.from(b.uv),
      bone, weight, indices: n > 65535 ? idx : Uint16Array.from(idx), skinned: true,
      ...(b.shade.length ? { vertexShade: Uint8Array.from(b.shade), color: [1, 1, 1] } : !tex ? { color: [0.75, 0.75, 0.75] } : {}),
      ...(p.material & POLY.TRANSPARENT && tex ? { alphaTest: true } : {}),
      ...(blend === POLY.BLEND_HALF ? { vertexAlpha: new Float32Array(n).fill(0.5) } : {}),
      // switched patterns (damage, variants) and additive / subtractive effects are hidden
      ...(p.pattern || blend === POLY.BLEND_ADD || blend === POLY.BLEND_SUB ? { defaultHidden: true } : {}),
    });
  }
  const skeleton = new NodeSkeleton(nodes);
  const motions: NodeMotion[] = [];
  for (const set of opts.actions ?? []) {
    set.actions.forEach((a, ai) => {
      if (a.bones.length !== f.bones.length || a.keyframes <= 0) return;
      const chan = new Map<number, NodeChannel>();
      const frames = Math.min(a.keyframes, 2000);
      f.bones.forEach((bn, bi) => {
        const pos: Array<[number, number[]]> = [], rot: Array<[number, number[]]> = [], scl: Array<[number, number[]]> = [];
        for (let fr = 0; fr <= frames; fr++) {
          const trs = matToTRS(col4(mul34(bn.m, actionMatrix(a.bones[bi]!, fr))));
          pos.push([fr, Array.from(trs.t)]); rot.push([fr, Array.from(trs.q)]); scl.push([fr, Array.from(trs.s)]);
        }
        chan.set(bi, { pos, rot, scl });
      });
      motions.push({ kind: 'node', name: `${set.name} · ${ai}`, tps: MASCOT_FPS, chan, duration: frames / MASCOT_FPS, frames: frames + 1 } as NodeMotion);
    });
  }
  const vis = meshes.filter((m) => !m.defaultHidden);
  const tex = (opts.textures ?? []).filter(Boolean).map((t) => t!.name);
  const info = [
    `Mascot Capsule MBAC v${f.version}: полигонов ${tris}, вершин ${f.vertices.length / 3}, костей ${f.bones.length}, текстур ${f.numTextures}${f.numPatterns > 1 ? `, паттернов ${f.numPatterns}` : ''}${motions.length ? `, анимаций ${motions.length}` : ''}`,
    tex.length ? `Текстуры (подобраны по именам файлов — в игре их назначает код): ${tex.join(', ')}` : f.polys.some((p) => p.tex >= 0) ? 'Текстура не найдена: игра назначает её кодом, рядом нет .bmp с подходящим именем' : '',
  ].filter(Boolean);
  if (!meshes.length) throw new Error('MBAC: нет полигонов');
  return { meshes, skeleton, motions, bounds: skinnedBounds(skeleton, vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info };
}
