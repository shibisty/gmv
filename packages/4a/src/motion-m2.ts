// 4A Engine animations of Metro: Last Light (2013) and the Redux versions (2014): motions/**/*.m2 (+ .m3 in Last Light).
// Reading follows the open MetroEX fork by GayEncounter (MIT, src/metro/MetroMotion.cpp); the code here is our own.
// .m2 = chunks: 0 = u32 version (14 Last Light, 15 Redux), u32 skeleton crc (as in the model's embedded skeleton), u16 bones, u16 locators;
//   1 = u16 flags (0x02 looped, 0x40 delta: added to the pose), f32 speed, accrue, falloff, u32 frames, u16 ×2, 128-bit bone mask,
//   u32 track block size, u32 size of its header with the offset table, 128-bit mask of high-quality bones;
//   9 = track block. In Last Light the block in .m2 is a light copy, the full one is in the .m3 next to it
//   (16 bytes: u32 0, u32 size of the copy, u32 table size, u32 crc — then the block).
// Track block: 128-bit bone mask (u32 big-endian, bit k of word d = bone d·32+k), u16 locators, u16 xforms, u32 size, 8 bytes,
//   then the table of u32 track offsets: per bone in the mask rotation, position (+ scale in Redux), then locators and root motion.
//   Last Light stores everything big-endian; Redux only the first (bones·2 + locators·3 + (xforms ? 2 : 0)) table entries
//   and their tracks, the rest little-endian.
// Track: u32 header (u16 key count, 4 bits type, 4 bits degree, 4 bits dimension); types: 1 raw floats (times, then values),
//   2 one value, 4 positions u16 ×3 (f32 time scale, f32 ×3 scale, f32 ×3 offset, u16 times, then values),
//   5 quaternions "smallest three" s16 ×3 (f32 time scale; dropped component index in the low bits of x and y, w sign in z),
//   7 empty. Times are seconds (time = key / scale). Degree 2 = quadratic B-spline over the keys (keys are control points).
// Quaternion components in the file are in the same order as the skeleton's x, y, z, w; in our notation they are conjugated
// (as the skeleton bones, metroBoneLocalQ).
import type { Keys, NodeChannel, NodeMotion } from '@gmvjs/core/types';

const FPS = 30;
/** (1 / 32766) / √2: scale of the three stored quaternion components. */
const QSCALE = 0.000021580504;

export interface MetroM2Header {
  version: number;
  skeletonCrc: number;
  bones: number;
  flags: number;
  frames: number;
  /** Bones that the animation changes (the info chunk mask). */
  affected: Set<number>;
  /** Track block of the .m2 (in Last Light a light copy, the full one is in .m3). */
  data: Uint8Array | null;
  /** Size of the block header with the offset table. */
  tableSize: number;
}

interface Curve { type: number; degree: number; times: number[]; values: number[][] }

function chunks(u: Uint8Array): Map<number, Uint8Array> {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), out = new Map<number, Uint8Array>();
  for (let p = 0; p + 8 <= u.length;) {
    const id = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    if (p + 8 + size > u.length) break;
    out.set(id, u.subarray(p + 8, p + 8 + size));
    p += 8 + size;
  }
  return out;
}

/** .m2 of Last Light (version 14) or Redux (15)? */
export function isMetroM2(u: Uint8Array): boolean {
  if (u.length < 26) return false;
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  const v = dv.getUint32(8, true);
  return dv.getUint32(0, true) === 0 && dv.getUint32(4, true) >= 12 && (v === 14 || v === 15);
}

export function metroM2Header(u: Uint8Array): MetroM2Header {
  const c = chunks(u), h = c.get(0), i = c.get(1);
  if (!h || h.length < 12 || !i || i.length < 46) throw new Error('Не анимация 4A (.m2): нет заголовка');
  const dh = new DataView(h.buffer, h.byteOffset, h.byteLength), di = new DataView(i.buffer, i.byteOffset, i.byteLength);
  const version = dh.getUint32(0, true);
  if (version !== 14 && version !== 15) throw new Error(`.m2: версия ${version} не поддерживается (нужна 14 или 15)`);
  const affected = new Set<number>();
  for (let b = 0; b < 128; b++) if (i[22 + (b >> 3)]! & (1 << (b & 7))) affected.add(b);
  return {
    version, skeletonCrc: dh.getUint32(4, true), bones: dh.getUint16(8, true),
    flags: di.getUint16(0, true), frames: di.getUint32(14, true), affected,
    data: c.get(9) ?? null, tableSize: di.getUint32(42, true),
  };
}

/** Last Light .m3: the full track block for the .m2 of the same name. */
export function metroM3Block(u: Uint8Array): { data: Uint8Array; tableSize: number; skeletonCrc: number } {
  if (u.length < 48) throw new Error('.m3: файл слишком мал');
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  return { data: u.subarray(16), tableSize: dv.getUint32(8, true), skeletonCrc: dv.getUint32(12, true) };
}

function readCurve(dv: DataView, o: number, be: boolean, dim: number): Curve {
  const le = !be, end = dv.byteLength;
  const empty: Curve = { type: 7, degree: 0, times: [], values: [] };
  if (o + 4 > end) return empty;
  const hdr = dv.getUint32(o, le), n = hdr & 0xffff, type = (hdr >>> 16) & 15, degree = (hdr >>> 20) & 15;
  o += 4;
  const times: number[] = [], values: number[][] = [];
  if (type === 2) {
    if (o + dim * 4 > end) return empty;
    values.push(Array.from({ length: dim }, (_, k) => dv.getFloat32(o + k * 4, le)));
    times.push(0);
  } else if (type === 1) {
    if (!n || o + n * 4 * (1 + dim) > end) return empty;
    for (let k = 0; k < n; k++) {
      times.push(dv.getFloat32(o + k * 4, le));
      const vo = o + n * 4 + k * dim * 4;
      values.push(Array.from({ length: dim }, (_, a) => dv.getFloat32(vo + a * 4, le)));
    }
  } else if (type === 4) {
    if (!n || o + 28 + n * 8 > end) return empty;
    const ts = dv.getFloat32(o, le), inv = Math.abs(ts) > 1e-12 ? 1 / ts : 0;
    const sc = [0, 1, 2].map((a) => dv.getFloat32(o + 4 + a * 4, le)), off = [0, 1, 2].map((a) => dv.getFloat32(o + 16 + a * 4, le));
    const tp = o + 28, vp = tp + n * 2;
    for (let k = 0; k < n; k++) {
      times.push(dv.getUint16(tp + k * 2, le) * inv);
      values.push([0, 1, 2].map((a) => dv.getUint16(vp + k * 6 + a * 2, le) * sc[a]! + off[a]!));
    }
  } else if (type === 5) {
    if (!n || o + 4 + n * 8 > end) return empty;
    const ts = dv.getFloat32(o, le), inv = Math.abs(ts) > 1e-12 ? 1 / ts : 0;
    const tp = o + 4, vp = tp + n * 2;
    for (let k = 0; k < n; k++) {
      times.push(dv.getUint16(tp + k * 2, le) * inv);
      const a = dv.getInt16(vp + k * 6, le), b = dv.getInt16(vp + k * 6 + 2, le), c = dv.getInt16(vp + k * 6 + 4, le);
      const x = a * QSCALE, y = b * QSCALE, z = c * QSCALE, t = 1 - x * x - y * y - z * z;
      const w = t > 0 ? (c & 1 ? -Math.sqrt(t) : Math.sqrt(t)) : 0;
      const q = [x, y, z];
      q.splice((b & 1) | ((a & 1) << 1), 0, w); // the dropped component goes back to its place (x, y, z, w)
      values.push(q);
    }
  } else return { type, degree, times, values };
  return { type, degree, times, values };
}

/** Value of a curve at time t: quadratic B-spline (degree 2) or linear between the keys. */
function sampleCurve(c: Curve, t: number, quat: boolean): number[] {
  const n = c.times.length, T = c.times, V = c.values;
  if (n === 1 || t <= T[0]!) return V[0]!;
  if (t >= T[n - 1]!) return V[n - 1]!;
  let lo = 0, hi = n;
  while (lo < hi) { const m = (lo + hi) >> 1; if (T[m]! <= t) lo = m + 1; else hi = m; }
  const knot = Math.min(lo, n - 1), cl = (i: number) => Math.max(0, Math.min(n - 1, i));
  const dim = V[0]!.length;
  let pts: number[][], w: number[];
  if (c.degree >= 2 && n >= 3) {
    const i0 = cl(knot - 2), i1 = cl(knot - 1), i2 = cl(knot), i3 = cl(knot + 1);
    const k0 = T[i0]!, k1 = T[i1]!, k2 = T[i2]!, k3 = T[i3]!, eps = 1e-7;
    const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
    if (k2 - k1 <= eps) w = [0, 1, 0];
    else {
      const u1 = clamp01((t - k1) / (k2 - k1));
      const u0 = k2 - k0 > eps ? clamp01((t - k0) / (k2 - k0)) : u1;
      const u2 = k3 - k1 > eps ? clamp01((t - k1) / (k3 - k1)) : u1;
      const w2 = u2 * u1, s = u0 + u1 - u0 * u1;
      w = [1 - s, s - w2, w2];
    }
    pts = [V[i0]!, V[i1]!, V[i2]!];
  } else {
    const a = knot - 1, span = T[knot]! - T[a]!;
    const f = span > 1e-7 ? Math.max(0, Math.min(1, (t - T[a]!) / span)) : 0;
    w = [1 - f, f];
    pts = [V[a]!, V[knot]!];
  }
  const out = new Array<number>(dim).fill(0);
  let prev: number[] | null = null;
  for (let k = 0; k < pts.length; k++) {
    let p = pts[k]!;
    if (quat && prev) {
      const d = p[0]! * prev[0]! + p[1]! * prev[1]! + p[2]! * prev[2]! + p[3]! * prev[3]!;
      if (d < 0) p = p.map((v) => -v);
    }
    prev = p;
    for (let a = 0; a < dim; a++) out[a] += w[k]! * p[a]!;
  }
  if (quat) { const l = Math.hypot(...out) || 1; for (let a = 0; a < 4; a++) out[a]! /= l; }
  return out;
}

/** File x, y, z, w -> our [w, x, y, z] (conjugated, as the skeleton bones). */
const toQ = (q: number[]): number[] => { const l = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!) || 1; return [q[3]! / l, -q[0]! / l, -q[1]! / l, -q[2]! / l]; };

function qmul(a: number[], b: number[]): number[] {
  const [aw, ax, ay, az] = a as [number, number, number, number], [bw, bx, by, bz] = b as [number, number, number, number];
  return [aw * bw - ax * bx - ay * by - az * bz, aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw];
}

export interface MetroM2Options {
  /** Bone number in the skeleton (embedded skeleton order) -> bone number in the model. */
  remap: (fileBone: number) => number;
  /** Rest pose of a skeleton bone (file order): position and our [w, x, y, z]; for delta animations. */
  rest?: (fileBone: number) => { t: number[]; q: number[] } | null;
  /** Full track block from the .m3 (Last Light). */
  m3?: Uint8Array | null;
}

/** Parse a Last Light / Redux .m2 (with the .m3 block if given) into a node animation, sampled at 30 frames per second. */
export function parseMetroM2(u: Uint8Array, name: string, opt: MetroM2Options): NodeMotion {
  const h = metroM2Header(u);
  let data = h.data, tableSize = h.tableSize;
  if (opt.m3) { const b = metroM3Block(opt.m3); data = b.data; tableSize = b.tableSize; }
  if (!data || data.length < 32) {
    // an animation without tracks (pose or empty): nothing changes
    return { kind: 'node', name, tps: FPS, chan: new Map(), duration: Math.max(h.frames - 1, 0) / FPS || 1 / FPS, frames: Math.max(h.frames, 1) };
  }
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const mask: number[] = [];
  for (let d = 0; d < 4; d++) { const v = dv.getUint32(d * 4, false); for (let k = 0; k < 32; k++) if ((v >>> k) & 1) mask.push(d * 32 + k); }
  const locators = dv.getUint16(16, false), xforms = dv.getUint16(18, false);
  const redux = h.version === 15, stride = redux ? 3 : 2;
  const swapUntil = redux ? mask.length * 2 + locators * 3 + (xforms ? 2 : 0) : Infinity;
  const entries = Math.min((data.length - 32) >> 2, tableSize > 32 ? (tableSize - 32) >> 2 : Infinity);
  const curve = (idx: number, dim: number): Curve | null => {
    if (idx >= entries) return null;
    const be = idx < swapUntil, off = dv.getUint32(32 + idx * 4, !be);
    if (off < 32 || off + 4 > data!.length) return null;
    const c = readCurve(dv, off, be, dim);
    return c.values.length ? c : null;
  };
  const delta = (h.flags & 0x40) !== 0;
  const tracks: Array<{ bone: number; fileBone: number; rot: Curve | null; pos: Curve | null; scl: Curve | null }> = [];
  let maxT = 0;
  mask.forEach((fileBone, fi) => {
    if (!h.affected.has(fileBone)) return;
    const rot = curve(fi * stride, 4), pos = curve(fi * stride + 1, 3), scl = redux ? curve(fi * stride + 2, 3) : null;
    for (const c of [rot, pos, scl]) if (c && c.times.length > 1) maxT = Math.max(maxT, c.times[c.times.length - 1]!);
    const bone = opt.remap(fileBone);
    if (bone >= 0 && (rot || pos || scl)) tracks.push({ bone, fileBone, rot, pos, scl });
  });
  const N = Math.max(1, Math.round(maxT * FPS) + 1);
  const chan = new Map<number, NodeChannel>();
  const sample = (c: Curve | null, quat: boolean): Keys<number[]> | null => {
    if (!c) return null;
    if (c.times.length === 1) return [[0, quat ? toQ(c.values[0]!) : c.values[0]!]];
    const out: Keys<number[]> = [];
    for (let k = 0; k < N; k++) { const v = sampleCurve(c, Math.min(k / FPS, maxT), quat); out.push([k, quat ? toQ(v) : v]); }
    return out;
  };
  for (const t of tracks) {
    const rot = sample(t.rot, true), pos = sample(t.pos, false), scl = sample(t.scl, false);
    if (!delta) { chan.set(t.bone, { rot, pos, scl }); continue; }
    // delta: offset over the rest pose (position added, rotation multiplied on the right)
    const rest = opt.rest?.(t.fileBone) ?? null;
    chan.set(t.bone, {
      rot: rot && rest ? rot.map(([k, q]) => [k, qmul(rest.q, q)]) : null,
      pos: pos && rest ? pos.map(([k, p]) => [k, [rest.t[0]! + p[0]!, rest.t[1]! + p[1]!, rest.t[2]! + p[2]!]]) : null,
      scl: null,
      add: { pos, rot },
    });
  }
  const duration = Math.max(maxT, (h.frames - 1) / FPS, 1 / FPS);
  return { kind: 'node', name, tps: FPS, chan, duration, frames: N };
}
