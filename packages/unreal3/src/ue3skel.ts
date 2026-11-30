// Unreal Engine 3 SkeletalMesh and AnimSet / AnimSequence (UT3, version 512).
//   SkeletalMesh: properties, Bounds, Materials[], MeshOrigin, RotOrigin, RefSkeleton[] (Name, Flags, Orientation,
//     Position, NumChildren, ParentIndex), SkeletalDepth, LODModels[]: Sections (material i16, chunk i16, first index,
//     triangles u16), IndexBuffer (bulk u16), f68, UsedBones, f74, Chunks (first vertex, rigid and soft vertices, bones,
//     counts, max influences), f80, NumVertices, Edges, f24, bulk, GPU skin (float/half UV flag, vertices: position,
//     tangent basis, 4 bone indices and weights by the chunk's bone map, UV).
//   AnimSequence: SequenceName, NumFrames, SequenceLength, RateScale, CompressedTrackOffsets (per track: translation
//     offset and key count, rotation offset and key count), Translation/RotationCompressionFormat, KeyEncodingFormat;
//     then CompressedByteStream. AnimSet: TrackBoneNames, Sequences.
// Bones and keys come in Unreal space (X forward, Y right, Z up); like UE2 meshes, Y is mirrored. UT3 stores
// RefSkeleton orientations of all bones the same way (checked by the distance of vertices to their bones in the bind
// pose: 2 cm against 73 cm for finger bones), and animation keys conjugated to them (checked on a standing pose:
// toes, thumbs and arms match the bind pose only after conjugation).
import { computeNormals, makeIndices, skinnedBounds } from '@gmvjs/core/geometry';
import { compose, mulCol } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Mesh, Model, NodeChannel, NodeMotion, VFile } from '@gmvjs/core/types';
import { objectBody, propNum3, Reader3, skipBulk, type Export3, type Prop3, type UPackage3 } from './ue3pkg';
import { exportOf3, materialImage3, resetMaterialCache3 } from './ue3mesh';
import { opened3, objArray3 } from './ue3tex';

const S = 0.01;

/** UE rotation (x, y, z, w) into our space with mirrored Y: [w, x, y, z]. */
const toOurs = (x: number, y: number, z: number, w: number): number[] => [w, -x, y, -z];

function half(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

/**
 * FPackedPosition: signed bit fields X:11, Y:11, Z:10 (X in the low bits on PC; on Xbox 360 the compiler allocates
 * them from the high bits), scaled by 1023 / 511, then by MeshExtension around MeshOrigin.
 */
export function unpackPosition3(v: number, le: boolean, ext: number[], org: number[]): number[] {
  const X = le ? (v << 21) >> 21 : v >> 21, Y = le ? (v << 10) >> 21 : (v << 11) >> 21, Z = le ? v >> 22 : (v << 22) >> 22;
  return [(X / 1023) * ext[0]! + org[0]!, (Y / 1023) * ext[1]! + org[1]!, (Z / 511) * ext[2]! + org[2]!];
}

interface Bone3 { name: string; q: number[]; t: number[]; parent: number }
interface Lod3 { sections: Array<{ mat: number; first: number; tris: number }>; indices: Uint16Array; pos: Float32Array; uv: Float32Array; bone: Uint8Array; weight: Uint8Array; nv: number }

export function readSkeletalMesh3(pkg: UPackage3, r: Reader3): { materials: number[]; bones: Bone3[]; lods: Lod3[] } {
  r.skip(28);
  const materials = r.arr((x) => x.i32(), 4096);
  r.vec(); r.i32(); r.i32(); r.i32();
  const bones = r.arr((x) => {
    const name = x.fname(); x.u32();
    const q = [x.f32(), x.f32(), x.f32(), x.f32()], t = x.vec();
    x.i32();
    const parent = x.i32();
    if (pkg.ver >= 515) x.i32();
    return { name, q, t, parent };
  }, 4096);
  r.i32();
  // LOD 0 is what is shown: a later LOD that does not parse (a game-specific stream) does not spoil the mesh
  const nl = r.i32(), lods: Lod3[] = [];
  for (let i = 0; i < nl && i < 16; i++) {
    try { lods.push(readLod3(pkg, r)); } catch (err) { if (!i) throw err; break; }
  }
  return { materials, bones, lods };
}

function readLod3(pkg: UPackage3, r: Reader3): Lod3 {
  const sections = r.arr((x) => {
    const mat = x.i16(); x.i16();
    const first = x.i32(), tris = pkg.ver < 806 ? x.u16() : x.i32();
    if (pkg.ver >= 599) x.u8v();
    return { mat, first, tris };
  }, 4096);
  if (pkg.ver >= 806) { r.i32(); r.u8v(); }
  const ib = r.bulk(), indices = new Uint16Array(ib.count), idv = new DataView(ib.data.buffer, ib.data.byteOffset, ib.data.byteLength);
  for (let i = 0; i < ib.count; i++) indices[i] = idv.getUint16(i * 2, pkg.le);
  if (pkg.ver < 686) r.arr((x) => x.u16());
  r.arr((x) => x.i16(), 4096);
  if (pkg.ver < 686) r.arr((x) => x.u8v());
  // chunks: bone maps for the GPU vertices (vertex bone indices are chunk-local)
  const chunks = r.arr((x) => {
    const first = x.i32();
    x.arr((y) => y.skip(12 + 12 + 8 + 1));
    x.arr((y) => y.skip(12 + 12 + 8 + 8));
    const map = x.arr((y) => y.i16(), 4096);
    const nr = x.i32(), ns = x.i32();
    if (pkg.ver >= 362) x.i32();
    return { first, count: nr + ns, map };
  }, 4096);
  r.i32();
  const nv = r.i32();
  if (pkg.ver < 686) r.arr((x) => x.skip(16));
  r.arr((x) => x.u8v(), 4096);
  skipBulk(r);
  // GPU skin vertex buffer: NumTexCoords of the LOD and of the buffer (709+), full precision UVs, packed positions (592+)
  let nTex = 1;
  if (pkg.ver >= 709) { r.i32(); nTex = Math.max(1, r.i32()); }
  const fullUV = r.i32() !== 0;
  let packed = false, ext = [1, 1, 1], org = [0, 0, 0];
  if (pkg.ver >= 592) { packed = r.i32() !== 0; ext = r.vec(); org = r.vec(); }
  const vb = r.bulk(), vdv = new DataView(vb.data.buffer, vb.data.byteOffset, vb.data.byteLength), le = pkg.le;
  const n = vb.count, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), bone = new Uint8Array(n * 4), weight = new Uint8Array(n * 4);
  const normalBytes = pkg.ver < 494 ? 12 : 8;
  // Xbox 360 keeps bone indices and weights as big-endian dwords: byte k of the influence sits at 3 - k
  const ib4 = (k: number) => (le ? k : 3 - k);
  for (let i = 0; i < n; i++) {
    let o = i * vb.size;
    let p: number[] = [];
    if (pkg.ver < 592) { p = [vdv.getFloat32(o, le), vdv.getFloat32(o + 4, le), vdv.getFloat32(o + 8, le)]; o += 12; }
    o += normalBytes;
    for (let k = 0; k < 4; k++) bone[i * 4 + k] = vb.data[o + ib4(k)]!;
    for (let k = 0; k < 4; k++) weight[i * 4 + k] = vb.data[o + 4 + ib4(k)]!;
    o += 8;
    if (pkg.ver >= 592 && packed) {
      p = unpackPosition3(vdv.getUint32(o, le), le, ext, org); o += 4;
    } else if (pkg.ver >= 592) { p = [vdv.getFloat32(o, le), vdv.getFloat32(o + 4, le), vdv.getFloat32(o + 8, le)]; o += 12; }
    pos[i * 3] = p[0]! * S; pos[i * 3 + 1] = -p[1]! * S; pos[i * 3 + 2] = p[2]! * S;
    if (fullUV) { uv[i * 2] = vdv.getFloat32(o, le); uv[i * 2 + 1] = vdv.getFloat32(o + 4, le); }
    else { uv[i * 2] = half(vdv.getUint16(o, le)); uv[i * 2 + 1] = half(vdv.getUint16(o + 2, le)); }
  }
  void nTex;
  // chunk-local bone indices → skeleton indices
  for (const c of chunks) for (let v = c.first; v < Math.min(n, c.first + c.count); v++) for (let k = 0; k < 4; k++) bone[v * 4 + k] = c.map[bone[v * 4 + k]!] ?? 0;
  return { sections, indices, pos, uv, bone, weight, nv: Math.max(nv, n) };
}

// ---------- animations ----------
export interface AnimSetInfo { pkg: UPackage3; exp: Export3; tracks: string[]; seqs: number[] }

/** AnimSet: TrackBoneNames (FName array) and Sequences (object array). */
export async function readAnimSet(pkg: UPackage3, e: Export3): Promise<AnimSetInfo> {
  const props = objectBody(await pkg.reader(e), e);
  const tb = props.get('TrackBoneNames'), tracks: string[] = [];
  if (tb?.value instanceof Uint8Array) { const r = new Reader3(tb.value, pkg); const n = r.i32(); for (let i = 0; i < n; i++) tracks.push(r.fname()); }
  return { pkg, exp: e, tracks, seqs: objArray3(pkg, props.get('Sequences')) };
}

function quatKey(fmt: string, r: Reader3, mins: number[], ranges: number[]): number[] {
  let x = 0, y = 0, z = 0, w = NaN;
  switch (fmt) {
    case 'ACF_None': x = r.f32(); y = r.f32(); z = r.f32(); w = r.f32(); break;
    case 'ACF_Float96NoW': x = r.f32(); y = r.f32(); z = r.f32(); break;
    case 'ACF_Fixed48NoW': x = (r.u16() - 32767) / 32767; y = (r.u16() - 32767) / 32767; z = (r.u16() - 32767) / 32767; break;
    case 'ACF_Fixed32NoW': case 'ACF_IntervalFixed32NoW': {
      const v = r.u32(), X = (v >>> 21) / 1023 - 1, Y = ((v >>> 10) & 0x7ff) / 1023 - 1, Z = (v & 0x3ff) / 511 - 1;
      if (fmt === 'ACF_Fixed32NoW') { x = X; y = Y; z = Z; } else { x = X * ranges[0]! + mins[0]!; y = Y * ranges[1]! + mins[1]!; z = Z * ranges[2]! + mins[2]!; }
      break;
    }
    case 'ACF_Float32NoW': {
      const v = r.u32(), f = (bits: number) => new Float32Array(new Uint32Array([bits]).buffer)[0]!;
      const X = v >>> 21, Y = (v >>> 10) & 0x7ff, Z = v & 0x3ff;
      x = f(((((X >> 7) & 7) + 123) << 23) | (((X & 0x7f) | (32 * (X & 0xfffffc00))) << 16));
      y = f(((((Y >> 7) & 7) + 123) << 23) | (((Y & 0x7f) | (32 * (Y & 0xfffffc00))) << 16));
      z = f(((((Z >> 6) & 7) + 123) << 23) | (((Z & 0x3f) | (32 * (Z & 0xfffffe00))) << 17));
      break;
    }
    case 'ACF_Identity': return [0, 0, 0, 1];
    default: throw new Error(`сжатие поворотов ${fmt} не поддерживается`);
  }
  if (Number.isNaN(w)) { const s = 1 - x * x - y * y - z * z; w = s > 0 ? Math.sqrt(s) : 0; }
  return [x, y, z, w];
}

/** One AnimSequence decoded into node channels (track i → skeleton node via the name map). */
export async function readAnimSequence(set: AnimSetInfo, ref: number, nodeOf: number[], rootNode: number): Promise<NodeMotion | null> {
  const { pkg } = set, e = pkg.exports[ref - 1];
  if (!e || e.className !== 'AnimSequence') return null;
  const r = await pkg.reader(e), props = objectBody(r, e);
  if (pkg.ver >= 577) r.arr((x) => { x.arr((y) => y.skip(12)); x.arr((y) => y.skip(16)); x.arr((y) => y.skip(4)); }, 65536); // RawAnimData
  const stream = r.bytes(Math.max(0, r.i32()));
  const name = String(props.get('SequenceName')?.value ?? e.name), frames = propNum3(props, 'NumFrames'), len = propNum3(props, 'SequenceLength') || frames / 30;
  const rate = (frames / (len || 1)) * (propNum3(props, 'RateScale') || 1);
  const offs = intArray(pkg, props.get('CompressedTrackOffsets'));
  const tFmt = String(props.get('TranslationCompressionFormat')?.value ?? 'ACF_None'), rFmt = String(props.get('RotationCompressionFormat')?.value ?? 'ACF_None');
  const variable = String(props.get('KeyEncodingFormat')?.value ?? '') === 'AKF_VariableKeyLerp';
  const sr = new Reader3(stream, pkg), chan = new Map<number, NodeChannel>();
  const times = (n: number): number[] => {
    const out: number[] = [];
    if (!variable || n <= 1) { for (let k = 0; k < n; k++) out.push(n > 1 ? (k * (frames - 1)) / (n - 1) : 0); return out; }
    for (let k = 0; k < n; k++) out.push(frames < 256 ? sr.u8v() : sr.u16());
    return out;
  };
  for (let j = 0; j < set.tracks.length; j++) {
    const node = nodeOf[j] ?? -1;
    if (node < 0) continue;
    const [tOff, tKeys, rOff, rKeys] = [offs[j * 4] ?? -1, offs[j * 4 + 1] ?? 0, offs[j * 4 + 2] ?? -1, offs[j * 4 + 3] ?? 0];
    const pos: Array<[number, number[]]> = [], rot: Array<[number, number[]]> = [];
    if (tKeys > 0 && tOff >= 0) {
      sr.pos = tOff;
      const vals: number[][] = [];
      for (let k = 0; k < tKeys; k++) {
        const fmt = tKeys === 1 ? 'ACF_None' : tFmt;
        let v: number[];
        if (fmt === 'ACF_None' || fmt === 'ACF_Float96NoW') v = sr.vec();
        else if (fmt === 'ACF_Fixed48NoW') { const sc = 128 / 32767; v = [(sr.u16() - 32767) * sc, (sr.u16() - 32767) * sc, (sr.u16() - 32767) * sc]; }
        else if (fmt === 'ACF_Identity') v = [0, 0, 0];
        else throw new Error(`сжатие смещений ${fmt} не поддерживается`);
        vals.push([v[0]! * S, -v[1]! * S, v[2]! * S]);
      }
      sr.pos = (sr.pos + 3) & ~3;
      const t = times(tKeys);
      vals.forEach((v, k) => pos.push([t[k]!, v]));
    }
    if (rKeys > 0 && rOff >= 0) {
      sr.pos = rOff;
      const fmt = rKeys === 1 ? 'ACF_Float96NoW' : rFmt;
      let mins = [0, 0, 0], ranges = [0, 0, 0];
      if (rKeys > 1 && (fmt === 'ACF_IntervalFixed32NoW' || pkg.ver < 761)) { mins = sr.vec(); ranges = sr.vec(); }
      const vals: number[][] = [];
      for (let k = 0; k < rKeys; k++) { const q = quatKey(fmt, sr, mins, ranges); vals.push(toOurs(-q[0]!, -q[1]!, -q[2]!, q[3]!)); }
      sr.pos = (sr.pos + 3) & ~3;
      const t = times(rKeys);
      vals.forEach((v, k) => rot.push([t[k]!, v]));
    }
    if (pos.length || rot.length) chan.set(node, { pos: pos.length ? pos : null, rot: rot.length ? rot : null, scl: null });
  }
  return { kind: 'node', name, tps: rate || 30, chan, duration: Math.max(1, frames - 1) / (rate || 30), frames };
}

function intArray(pkg: UPackage3, p: Prop3 | undefined): number[] {
  if (!p || !(p.value instanceof Uint8Array)) return [];
  return new Reader3(p.value, pkg).arr((x) => x.i32(), 1 << 22);
}

const setCache = new WeakMap<UPackage3, Map<number, Promise<AnimSetInfo | null>>>();
const titleCache = new WeakMap<UPackage3, Map<number, Promise<{ title: string; frames: number; len: number }>>>();

/** AnimSets in the open packages whose tracks mostly match the skeleton's bones (read once per package). */
async function animSetsFor(boneNames: string[]): Promise<AnimSetInfo[]> {
  const want = new Set(boneNames.map((b) => b.toLowerCase())), out: AnimSetInfo[] = [];
  for (const p of opened3.values()) {
    let c = setCache.get(p);
    if (!c) setCache.set(p, (c = new Map()));
    for (let i = 0; i < p.exports.length; i++) {
      const e = p.exports[i]!;
      if (e.className !== 'AnimSet') continue;
      try {
        let v = c.get(i);
        if (!v) c.set(i, (v = readAnimSet(p, e).catch(() => null)));
        const s = await v;
        if (!s) continue;
        const hit = s.tracks.filter((t) => want.has(t.toLowerCase())).length;
        if (s.tracks.length && hit * 2 >= s.tracks.length && s.seqs.length) out.push(s);
      } catch { /* skip */ }
    }
  }
  return out;
}

/** Name and length of a sequence from its properties (keys are decoded on selection). */
function seqTitle(pkg: UPackage3, ref: number): Promise<{ title: string; frames: number; len: number }> {
  let c = titleCache.get(pkg);
  if (!c) titleCache.set(pkg, (c = new Map()));
  let v = c.get(ref);
  if (!v) {
    const e = pkg.exports[ref - 1]!;
    v = pkg.reader(e).then((r) => { const pr = objectBody(r, e); return { title: String(pr.get('SequenceName')?.value ?? e.name), frames: propNum3(pr, 'NumFrames'), len: propNum3(pr, 'SequenceLength') || 1 }; }).catch(() => ({ title: e.name, frames: 0, len: 1 }));
    c.set(ref, v);
  }
  return v;
}

export interface SkelPart3 { pkg: UPackage3; exp: Export3; label?: string }
/** A rigid attachment (a weapon in the hand): its bind-pose geometry placed at bone × rel (viewer space, metres) and skinned to that bone. */
export interface SkelAttach3 { part: SkelPart3; bone: string; rel: number[] }
/** Material substitution (team skins): the material reference of a part → the material to use. */
export type MatSwap3 = (pkg: UPackage3, ref: number) => { pkg: UPackage3; ref: number };

/**
 * One SkeletalMesh or several parts of a modular character (UT3: head, torso, arms, thighs, boots, pads, helmet…).
 * The parts share bone names: the first part's skeleton is the base, bones it lacks are added from the other parts
 * (with their parents by name), and the vertices of each part are rebound to the merged skeleton by bone name.
 */
export async function buildSkeletal3(parts: SkelPart3[], attach: SkelAttach3[] = [], swap?: MatSwap3): Promise<Model & { verts: number; tris: number; bones: number }> {
  const bones: Array<{ name: string; q: number[]; t: number[]; parent: number }> = [], byName = new Map<string, number>();
  const meshes: Mesh[] = [], missing: string[] = [];
  let verts = 0, tris = 0;
  for (const part of parts) {
    const r = await part.pkg.reader(part.exp);
    objectBody(r, part.exp);
    const sk = readSkeletalMesh3(part.pkg, r), lod = sk.lods[0];
    if (!lod || !lod.pos.length) { if (parts.length === 1) throw new Error(`${part.exp.name}: в SkeletalMesh нет геометрии`); missing.push(`${part.exp.name}: нет геометрии`); continue; }
    // the part's bones in the merged skeleton
    const map = sk.bones.map(() => 0);
    sk.bones.forEach((b, i) => {
      const k = b.name.toLowerCase();
      let j = byName.get(k);
      if (j === undefined) {
        j = bones.length;
        bones.push({ name: b.name, q: toOurs(b.q[0]!, b.q[1]!, b.q[2]!, b.q[3]!), t: [b.t[0]! * S, -b.t[1]! * S, b.t[2]! * S], parent: i === 0 || b.parent >= i ? -1 : map[b.parent]! });
        byName.set(k, j);
      }
      map[i] = j;
    });
    const n = lod.pos.length / 3, boneF = new Float32Array(n * 4), weightF = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) { boneF[i] = map[lod.bone[i]!] ?? 0; weightF[i] = lod.weight[i]! / 255; }
    verts += n;
    for (const s of lod.sections) {
      const idx: number[] = [];
      for (let k = 0; k < s.tris * 3; k++) { const v = lod.indices[s.first + k]; if (v !== undefined && v < n) idx.push(v); }
      if (!idx.length) continue;
      tris += idx.length / 3;
      const mr = swap ? swap(part.pkg, sk.materials[s.mat] ?? 0) : { pkg: part.pkg, ref: sk.materials[s.mat] ?? 0 };
      const mat = await materialImage3(mr.pkg, mr.ref);
      if (mat.error) missing.push(`${mat.name}: ${mat.error}`);
      const mname = mat.name ? mat.name.split('.').pop() : 'без материала';
      meshes.push({
        name: part.label ? `${part.label} · ${mname}` : `${s.mat} · ${mname}`, texture: mat.image?.name ?? mat.name, shader: '', vertexCount: n, pos: lod.pos, nor: computeNormals(lod.pos, idx), uv: lod.uv,
        bone: boneF, weight: weightF, indices: makeIndices(n, idx), skinned: true, ...(mat.image ? { image: mat.image } : {}),
        ...(mat.blend === 'BLEND_Masked' ? { alphaTest: true } : {}),
      });
    }
  }
  if (!meshes.length) throw new Error('в частях SkeletalMesh нет геометрии');
  const local = bones.map((b) => { const m = new Float64Array(16); compose(b.t, b.q, [1, 1, 1], m); return m; });
  const world: Float64Array[] = [];
  bones.forEach((b, i) => { world[i] = b.parent >= 0 && b.parent < i ? mulCol(world[b.parent]!, local[i]!) : local[i]!; });
  const inv = (M: Float64Array) => { const o = new Float64Array(16); for (let c = 0; c < 3; c++) for (let rr = 0; rr < 3; rr++) o[c * 4 + rr] = M[rr * 4 + c]!; for (let rr = 0; rr < 3; rr++) o[12 + rr] = -(o[rr]! * M[12]! + o[4 + rr]! * M[13]! + o[8 + rr]! * M[14]!); o[15] = 1; return o; };
  const nodes: SkeletonNode[] = bones.map((b, i) => ({ name: b.name, parent: b.parent, local: local[i]!, offset: inv(world[i]!) }));
  const skeleton = new NodeSkeleton(nodes);
  for (const at of attach) {
    const bi = byName.get(at.bone.toLowerCase());
    if (bi === undefined) { missing.push(`${at.part.exp.name}: нет кости ${at.bone}`); continue; }
    try {
      const r = await at.part.pkg.reader(at.part.exp);
      objectBody(r, at.part.exp);
      const sk = readSkeletalMesh3(at.part.pkg, r), lod = sk.lods[0];
      if (!lod || !lod.pos.length) continue;
      const M = mulCol(world[bi]!, Float64Array.from(at.rel)), n = lod.pos.length / 3, pos = new Float32Array(n * 3);
      for (let v = 0; v < n; v++) {
        const x = lod.pos[v * 3]!, y = lod.pos[v * 3 + 1]!, z = lod.pos[v * 3 + 2]!;
        for (let k = 0; k < 3; k++) pos[v * 3 + k] = M[k]! * x + M[4 + k]! * y + M[8 + k]! * z + M[12 + k]!;
      }
      const boneF = new Float32Array(n * 4), weightF = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) { boneF[v * 4] = bi; weightF[v * 4] = 1; }
      verts += n;
      for (const s of lod.sections) {
        const idx: number[] = [];
        for (let k = 0; k < s.tris * 3; k++) { const v = lod.indices[s.first + k]; if (v !== undefined && v < n) idx.push(v); }
        if (!idx.length) continue;
        tris += idx.length / 3;
        const mat = await materialImage3(at.part.pkg, sk.materials[s.mat] ?? 0);
        if (mat.error) missing.push(`${mat.name}: ${mat.error}`);
        meshes.push({
          name: `${at.part.label ?? 'оружие'} · ${mat.name ? mat.name.split('.').pop() : 'без материала'}`, texture: mat.image?.name ?? mat.name, shader: '', vertexCount: n, pos, nor: computeNormals(pos, idx), uv: lod.uv,
          bone: boneF, weight: weightF, indices: makeIndices(n, idx), skinned: true, ...(mat.image ? { image: mat.image } : {}),
          ...(mat.blend === 'BLEND_Masked' ? { alphaTest: true } : mat.blend && mat.blend !== 'BLEND_Opaque' ? { defaultHidden: true } : {}),
        });
      }
    } catch (e) { missing.push(`${at.part.exp.name}: ${(e as Error).message}`); }
  }
  // animations: AnimSets of the open packages matching the skeleton; sequences are decoded on selection
  const motions: NodeMotion[] = [];
  for (const set of await animSetsFor(bones.map((b) => b.name))) {
    const nodeOf = set.tracks.map((t) => byName.get(t.toLowerCase()) ?? -1);
    for (const ref of set.seqs) {
      const e = set.pkg.exports[ref - 1];
      if (!e) continue;
      const { title, frames, len } = await seqTitle(set.pkg, ref);
      const stub: NodeMotion = { kind: 'node', name: `${title} (${set.exp.name})`, tps: frames / len || 30, chan: new Map(), duration: len, frames, source: set.exp.name };
      stub.load = async () => (await readAnimSequence(set, ref, nodeOf, 0)) ?? stub;
      motions.push(stub);
    }
  }
  const info: string[] = [];
  if (!motions.length) info.push('Анимации — AnimSet из пакетов CH_Anim*.upk: откройте «Папку игры»');
  if (missing.length) info.push(`Материалы без текстуры: ${[...new Set(missing)].slice(0, 6).join('; ')}`);
  return { meshes, skeleton, motions, bounds: skinnedBounds(skeleton, meshes), flipZ: false, defaultZUp: true, cameraYaw: 0, info, verts, tris, bones: bones.length };
}

/** A SkeletalMesh in its bind pose as plain geometry (meshes placed on a map: power nodes, flag bases, skeletons). */
export async function skeletalStatic3(pkg: UPackage3, exp: Export3, maxTex = 2048): Promise<{ meshes: Mesh[]; missing: string[] }> {
  const r = await pkg.reader(exp);
  objectBody(r, exp);
  const sk = readSkeletalMesh3(pkg, r), lod = sk.lods[0], meshes: Mesh[] = [], missing: string[] = [];
  if (!lod || !lod.pos.length) return { meshes, missing };
  const n = lod.pos.length / 3;
  for (const s of lod.sections) {
    const idx: number[] = [];
    for (let k = 0; k < s.tris * 3; k++) { const v = lod.indices[s.first + k]; if (v !== undefined && v < n) idx.push(v); }
    if (!idx.length) continue;
    const mat = await materialImage3(pkg, sk.materials[s.mat] ?? 0, maxTex);
    if (mat.error) missing.push(mat.name);
    meshes.push({
      name: `${exp.name} · ${mat.name ? mat.name.split('.').pop() : 'без материала'}`, texture: mat.image?.name ?? mat.name, vertexCount: n, pos: lod.pos, nor: computeNormals(lod.pos, idx), uv: lod.uv,
      bone: new Float32Array(0), weight: new Float32Array(0), indices: makeIndices(n, idx), skinned: false, ...(mat.image ? { image: mat.image } : {}),
      ...(mat.blend === 'BLEND_Masked' ? { alphaTest: true } : mat.blend && mat.blend !== 'BLEND_Opaque' ? { defaultHidden: true } : {}),
    });
  }
  return { meshes, missing };
}

export async function loadSkeletalMesh3(main: VFile): Promise<Model> {
  resetMaterialCache3();
  const { pkg, exp } = await exportOf3(main);
  const m = await buildSkeletal3([{ pkg, exp }]);
  m.info = [`Unreal Engine 3 SkeletalMesh: ${pkg.objPath(pkg.exports.indexOf(exp) + 1)} (пакет v${pkg.ver})`, `Вершин ${m.verts}, треугольников ${m.tris}, костей ${m.bones}, секций ${m.meshes.length}, анимаций ${m.motions.length}`, ...m.info];
  return m;
}
