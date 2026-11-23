// BC6H (BPTC float, unsigned UF16): 4×4 blocks to linear RGB floats. All 14 modes per the Direct3D 11 specification.
import { ANCHOR2, PART2 } from './bc7';

/**
 * Header bit layout of each mode after the mode bits, in the specification's notation: channel (r/g/b), endpoint
 * (w x y z), bits hi:lo (stored lo first) or R hi:lo (stored hi first, "reversed"); `d` is the 5-bit partition.
 */
const LAYOUT: string[] = [
  'gy4 by4 bz4 rw9:0 gw9:0 bw9:0 rx4:0 gz4 gy3:0 gx4:0 bz0 gz3:0 bx4:0 bz1 by3:0 ry4:0 bz2 rz4:0 bz3 d',
  'gy5 gz4 gz5 rw6:0 bz0 bz1 by4 gw6:0 by5 bz2 gy4 bw6:0 bz3 bz5 bz4 rx5:0 gy3:0 gx5:0 gz3:0 bx5:0 by3:0 ry5:0 rz5:0 d',
  'rw9:0 gw9:0 bw9:0 rx4:0 rw10 gy3:0 gx3:0 gw10 bz0 gz3:0 bx3:0 bw10 bz1 by3:0 ry4:0 bz2 rz4:0 bz3 d',
  'rw9:0 gw9:0 bw9:0 rx3:0 rw10 gz4 gy3:0 gx4:0 gw10 gz3:0 bx3:0 bw10 bz1 by3:0 ry3:0 bz0 bz2 rz3:0 gy4 bz3 d',
  'rw9:0 gw9:0 bw9:0 rx3:0 rw10 by4 gy3:0 gx3:0 gw10 bz0 gz3:0 bx4:0 bw10 by3:0 ry3:0 bz1 bz2 rz3:0 bz4 bz3 d',
  'rw8:0 by4 gw8:0 gy4 bw8:0 bz4 rx4:0 gz4 gy3:0 gx4:0 bz0 gz3:0 bx4:0 bz1 by3:0 ry4:0 bz2 rz4:0 bz3 d',
  'rw7:0 gz4 by4 gw7:0 bz2 gy4 bw7:0 bz3 bz4 rx5:0 gy3:0 gx4:0 bz0 gz3:0 bx4:0 bz1 by3:0 ry5:0 rz5:0 d',
  'rw7:0 bz0 by4 gw7:0 gy5 gy4 bw7:0 gz5 bz4 rx4:0 gz4 gy3:0 gx5:0 gz3:0 bx4:0 bz1 by3:0 ry4:0 bz2 rz4:0 bz3 d',
  'rw7:0 bz1 by4 gw7:0 by5 gy4 bw7:0 bz5 bz4 rx4:0 gz4 gy3:0 gx4:0 bz0 gz3:0 bx5:0 by3:0 ry4:0 bz2 rz4:0 bz3 d',
  'rw5:0 gz4 bz0 bz1 by4 gw5:0 gy5 by5 bz2 gy4 bw5:0 gz5 bz3 bz5 bz4 rx5:0 gy3:0 gx5:0 gz3:0 bx5:0 by3:0 ry5:0 rz5:0 d',
  'rw9:0 gw9:0 bw9:0 rx9:0 gx9:0 bx9:0',
  'rw9:0 gw9:0 bw9:0 rx8:0 rw10 gx8:0 gw10 bx8:0 bw10',
  'rw9:0 gw9:0 bw9:0 rx7:0 rwR11:10 gx7:0 gwR11:10 bx7:0 bwR11:10',
  'rw9:0 gw9:0 bw9:0 rx3:0 rwR15:10 gx3:0 gwR15:10 bx3:0 bwR15:10',
];
/** Endpoint precision and delta bits (r, g, b) per mode; 0 deltas = not transformed. */
const EPB = [10, 7, 11, 11, 11, 9, 8, 8, 8, 6, 10, 11, 12, 16];
const DELTA = [[5, 5, 5], [6, 6, 6], [5, 4, 4], [4, 5, 4], [4, 4, 5], [5, 5, 5], [6, 5, 5], [5, 6, 5], [5, 5, 6], [0, 0, 0], [0, 0, 0], [9, 9, 9], [8, 8, 8], [4, 4, 4]];
/** Mode from the 5-bit value (2-bit modes 0 and 1 handled apart); -1 = reserved. */
const MODE5: Record<number, number> = { 2: 2, 6: 3, 10: 4, 14: 5, 18: 6, 22: 7, 26: 8, 30: 9, 3: 10, 7: 11, 11: 12, 15: 13 };
const W3 = [0, 9, 18, 27, 37, 46, 55, 64], W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];

type Op = { kind: 'bits'; ch: number; ep: number; hi: number; lo: number; rev: boolean } | { kind: 'part' };
const OPS: Op[][] = LAYOUT.map((s) => s.split(' ').map((t): Op => {
  if (t === 'd') return { kind: 'part' };
  const m = /^([rgb])([wxyz])(R?)(\d+)(?::(\d+))?$/.exec(t)!;
  const hi = +m[4]!, lo = m[5] === undefined ? hi : +m[5]!;
  return { kind: 'bits', ch: 'rgb'.indexOf(m[1]!), ep: 'wxyz'.indexOf(m[2]!), hi, lo, rev: m[3] === 'R' };
}));

const half = new Float32Array(32768);
for (let h = 0; h < 32768; h++) { const e = h >> 10, m = h & 1023; half[h] = e === 0 ? m * 2 ** -24 : e === 31 ? 65504 : (1 + m / 1024) * 2 ** (e - 15); }

const W = new Uint32Array(4), E = new Int32Array(12);
/** Decode one block into out (16 × RGB floats, row by row). */
export function decodeBC6HBlock(src: Uint8Array, off: number, out: Float32Array): void {
  for (let k = 0; k < 4; k++) W[k] = (src[off + k * 4]! | (src[off + k * 4 + 1]! << 8) | (src[off + k * 4 + 2]! << 16) | (src[off + k * 4 + 3]! << 24)) >>> 0;
  let bit = 0;
  const get = (n: number) => {
    const w = bit >>> 5, sh = bit & 31;
    let v = W[w]! >>> sh;
    if (sh + n > 32 && w < 3) v |= W[w + 1]! << (32 - sh);
    bit += n;
    return (v & ((1 << n) - 1)) >>> 0;
  };
  let mode = get(2);
  if (mode > 1) { bit = 0; mode = MODE5[get(5)] ?? -1; }
  if (mode < 0) { out.fill(0); return; }
  E.fill(0);
  let part = 0;
  for (const op of OPS[mode]!) {
    if (op.kind === 'part') { part = get(5); continue; }
    const n = op.hi - op.lo + 1;
    let v = get(n);
    if (op.rev) { let r = 0; for (let i = 0; i < n; i++) r |= ((v >> i) & 1) << (n - 1 - i); v = r; }
    E[op.ep * 3 + op.ch] |= v << op.lo;
  }
  const two = mode < 10, epb = EPB[mode]!, d = DELTA[mode]!, mask = (1 << epb) - 1;
  if (d[0]) {
    for (let e = 1; e < (two ? 4 : 2); e++) for (let c = 0; c < 3; c++) {
      let v = E[e * 3 + c]!;
      if (v & (1 << (d[c]! - 1))) v -= 1 << d[c]!; // sign-extend the delta
      E[e * 3 + c] = (E[c]! + v) & mask;
    }
  }
  for (let i = 0; i < (two ? 12 : 6); i++) {
    const x = E[i]!;
    E[i] = epb >= 15 ? x : x === 0 ? 0 : x === mask ? 0xffff : ((x << 15) + 0x4000) >> (epb - 1);
  }
  const p = PART2[part]!, anchor = ANCHOR2[part]!;
  for (let i = 0; i < 16; i++) {
    const s = two ? (p >> i) & 1 : 0;
    const nb = two ? (i === 0 || i === anchor ? 2 : 3) : (i === 0 ? 3 : 4);
    const idx = get(nb), w = (two ? W3 : W4)[idx]!;
    for (let c = 0; c < 3; c++) {
      const v = ((64 - w) * E[s * 6 + c]! + w * E[s * 6 + 3 + c]! + 32) >> 6;
      out[i * 3 + c] = half[((v * 31) >> 6) & 0x7fff]!;
    }
  }
}

/** Decode BC6H UF16 (w×h) starting at off: linear RGB floats, 3 per pixel. */
export function decodeBC6H(src: Uint8Array, off: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h * 3), px = new Float32Array(48), bw = (w + 3) >> 2, bh = (h + 3) >> 2;
  for (let by = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++, off += 16) {
      decodeBC6HBlock(src, off, px);
      for (let y = 0; y < 4; y++) {
        const yy = by * 4 + y;
        if (yy >= h) break;
        for (let x = 0; x < 4; x++) {
          const xx = bx * 4 + x;
          if (xx >= w) break;
          const o = (yy * w + xx) * 3, q = (y * 4 + x) * 3;
          out[o] = px[q]!; out[o + 1] = px[q + 1]!; out[o + 2] = px[q + 2]!;
        }
      }
    }
  return out;
}

/** BC6H to RGBA8 for display: Reinhard-free clamp with sRGB-ish gamma (exposure multiplies first). */
export function bc6hToRGBA8(rgb: Float32Array, exposure = 1): Uint8Array {
  const n = rgb.length / 3, out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.min(255, Math.round(Math.pow(Math.max(0, rgb[i * 3 + c]! * exposure), 1 / 2.2) * 255));
    out[i * 4 + 3] = 255;
  }
  return out;
}
