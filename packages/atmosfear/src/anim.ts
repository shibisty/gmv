// AtmosFear skeletons and CHA animations. CHA chunks: 0xE002 bone count, 0xE003 frames, 0xE007 duration (s), 0xE004 bone
// names (64 bytes), 0xE010 per bone: index + position per frame, 0xE011 per bone: index + quaternion (x y z w) per frame.
// Positions and rotations are in model space; a rotation turns the bone from its bind orientation (bind = bone position only).
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { NodeChannel, NodeMotion } from '@gmvjs/core/types';
import { ChunkReader, readChunks } from './chunks';
import type { Bone } from './geometry';

const T = (x: number, y: number, z: number) => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);

/** Bind pose: each bone at its model-space position, no rotation (animations rotate from there). */
export function skeletonOf(bones: Bone[]): NodeSkeleton {
  const nodes: SkeletonNode[] = bones.map((b) => {
    const p = b.parent >= 0 ? bones[b.parent]!.pos : [0, 0, 0];
    return { name: b.name, parent: b.parent, local: T(b.pos[0] - p[0]!, b.pos[1] - p[1]!, b.pos[2] - p[2]!), offset: T(-b.pos[0], -b.pos[1], -b.pos[2]) };
  });
  return new NodeSkeleton(nodes);
}

/** q (w x y z) conjugate times v. */
function rotInv(q: number[], v: number[]): number[] {
  const [w, x, y, z] = [q[0]!, -q[1]!, -q[2]!, -q[3]!];
  const tx = 2 * (y * v[2]! - z * v[1]!), ty = 2 * (z * v[0]! - x * v[2]!), tz = 2 * (x * v[1]! - y * v[0]!);
  return [v[0]! + w * tx + (y * tz - z * ty), v[1]! + w * ty + (z * tx - x * tz), v[2]! + w * tz + (x * ty - y * tx)];
}
const qmulConj = (a: number[], b: number[]) => {
  // conj(a) * b, quaternions w x y z
  const [aw, ax, ay, az] = [a[0]!, -a[1]!, -a[2]!, -a[3]!], [bw, bx, by, bz] = [b[0]!, b[1]!, b[2]!, b[3]!];
  return [aw * bw - ax * bx - ay * by - az * bz, aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw];
};

export interface Cha { names: string[]; frames: number; duration: number; pos: Map<number, Float32Array>; rot: Map<number, Float32Array> }

export function readCha(u8: Uint8Array): Cha {
  const r = new ChunkReader(u8), chunks = readChunks(u8, 0);
  let frames = 0, duration = 0, names: string[] = [];
  const pos = new Map<number, Float32Array>(), rot = new Map<number, Float32Array>();
  for (const c of chunks) {
    if (c.id === 0xe003) frames = r.u32(c);
    else if (c.id === 0xe007) duration = r.dv.getFloat32(c.off, true);
    else if (c.id === 0xe004) names = r.fixed(c, 64);
    else if (c.id === 0xe010) pos.set(r.u32(c), r.f32s(c, 4));
    else if (c.id === 0xe011) rot.set(r.u32(c), r.f32s(c, 4));
  }
  if (!frames || !names.length) throw new Error('CHA: нет кадров или костей');
  return { names, frames, duration, pos, rot };
}

/** CHA → NodeMotion for a model skeleton (bones matched by name; world transforms turned into parent-relative ones). */
export function chaMotion(cha: Cha, bones: Bone[], name: string): NodeMotion {
  const byName = new Map(bones.map((b, i) => [b.name.toLowerCase(), i] as const));
  const track = new Map<number, number>(); // model bone → CHA track
  cha.names.forEach((n, i) => { const b = byName.get(n.toLowerCase()); if (b !== undefined) track.set(b, i); });
  const F = cha.frames;
  // world transform of a model bone at frame f: from its track, or bind (no track)
  const world = (b: number, f: number): { p: number[]; q: number[] } => {
    const t = track.get(b);
    const P = t !== undefined ? cha.pos.get(t) : undefined, Q = t !== undefined ? cha.rot.get(t) : undefined;
    const p = P && P.length >= (f + 1) * 3 ? [P[f * 3]!, P[f * 3 + 1]!, P[f * 3 + 2]!] : [...bones[b]!.pos];
    const q = Q && Q.length >= (f + 1) * 4 ? [Q[f * 4 + 3]!, Q[f * 4]!, Q[f * 4 + 1]!, Q[f * 4 + 2]!] : [1, 0, 0, 0];
    return { p, q };
  };
  const chan = new Map<number, NodeChannel>();
  bones.forEach((b, i) => {
    if (!track.has(i)) return;
    const pk: Array<[number, number[]]> = [], rk: Array<[number, number[]]> = [];
    for (let f = 0; f < F; f++) {
      const w = world(i, f);
      if (b.parent < 0) { pk.push([f, w.p]); rk.push([f, w.q]); continue; }
      const pw = world(b.parent, f);
      pk.push([f, rotInv(pw.q, [w.p[0]! - pw.p[0]!, w.p[1]! - pw.p[1]!, w.p[2]! - pw.p[2]!])]);
      rk.push([f, qmulConj(pw.q, w.q)]);
    }
    chan.set(i, { pos: pk, rot: rk, scl: null });
  });
  const tps = cha.duration > 0 && F > 1 ? (F - 1) / cha.duration : 25;
  return { kind: 'node', name, tps, chan, duration: F > 1 ? (F - 1) / tps : 0, frames: F };
}
