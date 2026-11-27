// Synthetic AtmosFear files: CMF models / CSF sectors ("UBFC" + chunk stream) and CHA animations (bare chunk stream).
import { Bin } from './bin';

type Ch = [number, Uint8Array];
const chunk = (id: number, data: Uint8Array | ((b: Bin) => void)): Ch => {
  if (data instanceof Uint8Array) return [id, data];
  const b = new Bin(); data(b); return [id, b.toU8()];
};
function stream(chunks: Ch[], ubfc: boolean): Uint8Array {
  const b = new Bin();
  if (ubfc) b.u32(0x43464255).u32(0);
  for (const [id, d] of chunks) b.u32(id).u32(d.length).bytes(d);
  return b.toU8();
}

export interface AfGeo {
  verts: number[][];
  /** Quads (a triangle repeats its third index). */
  faces: number[][];
  /** Per face: 4 (u, v) pairs. */
  uv?: number[][][];
  shaders: string[];
  faceMat?: number[];
  /** Per vertex: [bone0, bone1, w0, w1]. */
  skin?: number[][];
}
export interface AfBone { name: string; parent: number; pos: [number, number, number] }

function geoChunks(g: AfGeo): Ch[] {
  const out: Ch[] = [chunk(0x2000, new Uint8Array(0)), chunk(0x2011, (b) => b.u32(g.faces.length)), chunk(0x2012, (b) => b.u32(g.verts.length))];
  out.push(chunk(0x2013, (b) => { for (const f of g.faces) for (const i of f) b.u32(i); }));
  out.push(chunk(0x2020, (b) => g.faces.forEach((_, fi) => { const q = g.uv?.[fi] ?? [[0, 0], [0, 0], [0, 0], [0, 0]]; for (const p of q) b.f32(p[0]!); for (const p of q) b.f32(p[1]!); })));
  out.push(chunk(0x201a, (b) => g.faces.forEach((_, fi) => b.u32(g.faceMat?.[fi] ?? 0))));
  out.push(chunk(0x2023, (b) => { for (const v of g.verts) b.f32s(...v); }));
  if (g.skin) {
    out.push(chunk(0xf040, (b) => g.skin!.forEach((s) => b.u32(s[0]!))), chunk(0xf041, (b) => g.skin!.forEach((s) => b.u32(s[1]!))));
    out.push(chunk(0xf050, (b) => g.skin!.forEach((s) => b.f32(s[2]!))), chunk(0xf051, (b) => g.skin!.forEach((s) => b.f32(s[3]!))));
  }
  out.push(chunk(0x2040, (b) => b.u32(g.shaders.length)));
  out.push(chunk(0x2041, (b) => { for (const s of g.shaders) { b.u16(s.length); for (const c of s) b.u8(c.charCodeAt(0)); } }));
  out.push(chunk(0x3000, new Uint8Array(0)));
  return out;
}

export function makeCmf(g: AfGeo, bones: AfBone[] = []): Uint8Array {
  const ch: Ch[] = [chunk(0xf001, (b) => b.zeros(44)), chunk(0x0001, new Uint8Array(0))];
  if (bones.length) {
    ch.push(chunk(0xf010, (b) => b.u32(bones.length)));
    ch.push(chunk(0xf011, (b) => { for (const x of bones) b.fixed(x.name, 32); }));
    ch.push(chunk(0xf012, (b) => { for (const x of bones) b.f32s(...x.pos); }));
    ch.push(chunk(0xf014, (b) => { for (const x of bones) b.u16(x.parent < 0 ? 0xffff : x.parent); }));
    ch.push(chunk(0xf015, (b) => { for (const _ of bones) b.f32s(1, 0, 0, 0, 1, 0, 0, 0, 1); }));
  }
  ch.push(...geoChunks(g));
  return stream(ch, true);
}

export interface AfEntity { type: string; pos: [number, number, number]; /** 3×3 rows */ rot?: number[] }
/** A CSF with sectors: each a name, geometry and entities. */
export function makeCsf(sectors: Array<{ name: string; geo: AfGeo; entities?: AfEntity[] }>): Uint8Array {
  const ch: Ch[] = [chunk(0x0020, new Uint8Array(0))];
  for (const s of sectors) {
    ch.push(chunk(0x0001, new Uint8Array(0)), chunk(0x1003, (b) => b.fixed(s.name, 64)));
    ch.push(...geoChunks(s.geo));
    const e = s.entities ?? [];
    ch.push(chunk(0x1300, new Uint8Array(0)));
    ch.push(chunk(0x1301, (b) => { for (const x of e) b.fixed(x.type, 32); }));
    ch.push(chunk(0x1302, (b) => { for (const x of e) b.f32s(...x.pos); }));
    ch.push(chunk(0x1303, (b) => { for (const x of e) b.f32s(...(x.rot ?? [1, 0, 0, 0, 1, 0, 0, 0, 1])); }));
  }
  return stream(ch, true);
}

/** CHA: per bone positions and quaternions (x y z w) per frame, model space. */
export function makeCha(names: string[], frames: number, duration: number, pos: number[][][], rot: number[][][]): Uint8Array {
  const ch: Ch[] = [chunk(0xe001, new Uint8Array(0)), chunk(0xe002, (b) => b.u32(names.length)), chunk(0xe003, (b) => b.u32(frames)), chunk(0xe007, (b) => b.f32(duration))];
  ch.push(chunk(0xe004, (b) => { for (const n of names) b.fixed(n, 64); }));
  names.forEach((_, i) => ch.push(chunk(0xe010, (b) => { b.u32(i); for (const p of pos[i]!) b.f32s(...p); })));
  names.forEach((_, i) => ch.push(chunk(0xe011, (b) => { b.u32(i); for (const q of rot[i]!) b.f32s(...q); })));
  return stream(ch, false);
}
