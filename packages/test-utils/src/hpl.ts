// Synthetic HPL2 .msh / .anm files (MeshLoaderMSH layout, version 7).
import { Bin } from './bin';

export interface HplBone { name: string; parent: number; /** Translation of the local matrix. */ t: [number, number, number] }
export interface HplSub {
  name: string; material: string;
  pos: number[][]; nor?: number[][]; uv?: number[][]; idx: number[];
  /** [vertex, bone, weight] */
  pairs?: Array<[number, number, number]>;
  collide?: boolean;
}
export interface HplKey { time: number; t: [number, number, number]; q: [number, number, number, number] /* x y z w */ }
export interface HplAnim { name: string; length: number; tracks: Array<{ name: string; keys: HplKey[] }> }

const MAGIC = 0x76034569;
/** Row-major identity with translation in m[0][3], m[1][3], m[2][3]. */
const mat = (b: Bin, t: number[] = [0, 0, 0]) => b.f32s(1, 0, 0, t[0]!, 0, 1, 0, t[1]!, 0, 0, 1, t[2]!, 0, 0, 0, 1);

function anim(b: Bin, a: HplAnim) {
  b.cstr(a.name).f32(a.length).i32(a.tracks.length);
  for (const t of a.tracks) {
    b.cstr(t.name).i16(3).i32(t.keys.length);
    for (const k of t.keys) b.f32(k.time).f32s(...k.t).f32s(...k.q);
  }
}

export function makeMsh(subs: HplSub[], bones: HplBone[] = [], anims: HplAnim[] = []): Uint8Array {
  const b = new Bin();
  b.i32(MAGIC).i32(7).i32(subs.length).i32(anims.length).u8(bones.length ? 1 : 0);
  if (bones.length) {
    const kids = (p: number) => bones.map((x, i) => [x, i] as const).filter(([x]) => x.parent === p);
    const write = (i: number) => { const x = bones[i]!; b.cstr(x.name).cstr(x.name); mat(b, x.t); const k = kids(i); b.i32(k.length); for (const [, j] of k) write(j); };
    const roots = kids(-1);
    b.i32(roots.length);
    for (const [, j] of roots) write(j);
  }
  b.i32(0); // nodes
  for (const s of subs) {
    b.cstr(s.name).cstr(s.material); mat(b); b.f32s(1, 1, 1).u8(s.collide ? 1 : 0);
    b.i32(0); // colliders
    const pairs = s.pairs ?? [];
    b.i32(pairs.length);
    for (const [v, bi, w] of pairs) b.i32(v).i32(bi).f32(w);
    const n = s.pos.length, arrays: Array<[number, number, number[][]]> = [[1, 4, s.pos.map((p) => [...p, 1])]];
    if (s.nor) arrays.unshift([0, 3, s.nor]);
    if (s.uv) arrays.push([5, 3, s.uv.map((u) => [...u, 0])]);
    b.i32(n).i32(arrays.length);
    for (const [type, el, data] of arrays) { b.i16(type).i16(0).i32(0).i32(el); for (const v of data) b.f32s(...v.slice(0, el)); }
    b.i32(s.idx.length);
    for (const i of s.idx) b.i32(i);
  }
  b.i32(anims.length);
  for (const a of anims) anim(b, a);
  return b.toU8();
}

export function makeAnm(a: HplAnim): Uint8Array {
  const b = new Bin();
  b.i32(MAGIC).i32(7);
  anim(b, a);
  return b.toU8();
}
