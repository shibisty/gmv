// HPL2 binary meshes (.msh, magic 0x76034569, version 7) and animations (.anm, same header + one animation).
// Layout from MeshLoaderMSH.cpp: little-endian, strings are NUL-terminated, matrices are 16 floats row-major
// (translation in m[0][3], m[1][3], m[2][3]), bool is one byte, quaternions are x y z w.
export const MSH_MAGIC = 0x76034569;

export interface MshBone { name: string; parent: number; /** Local matrix (row-major as in the file). */ m: Float32Array }
export interface MshNode { name: string; parent: number; m: Float32Array; flags: number }
export interface MshArray { type: number; format: number; elements: number; data: Float32Array | Int32Array | Uint8Array }
export interface MshSubmesh {
  name: string; material: string; m: Float32Array; scale: number[]; collide: boolean;
  /** vtxIdx, boneIdx, weight */
  pairs: { vtx: Int32Array; bone: Int32Array; weight: Float32Array };
  vertexCount: number; arrays: MshArray[]; indices: Int32Array;
}
export interface MshKey { time: number; t: number[]; q: number[] /* x y z w */ }
export interface MshTrack { name: string; flags: number; keys: MshKey[] }
export interface MshAnimation { name: string; length: number; tracks: MshTrack[] }
export interface MshFile { bones: MshBone[]; nodes: MshNode[]; submeshes: MshSubmesh[]; animations: MshAnimation[] }

/** Vertex array kinds (eVertexBufferElement). */
export const EL = { Normal: 0, Position: 1, Color0: 2, Color1: 3, Tangent: 4, Texture0: 5, Texture1: 6 } as const;

class Reader {
  o = 0;
  readonly dv: DataView;
  constructor(readonly u8: Uint8Array) { this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  need(n: number) { if (this.o + n > this.u8.length) throw new Error('MSH: файл обрезан'); }
  i32() { this.need(4); const v = this.dv.getInt32(this.o, true); this.o += 4; return v; }
  i16() { this.need(2); const v = this.dv.getInt16(this.o, true); this.o += 2; return v; }
  f32() { this.need(4); const v = this.dv.getFloat32(this.o, true); this.o += 4; return v; }
  bool() { this.need(1); return this.u8[this.o++] !== 0; }
  str() {
    let e = this.o;
    while (e < this.u8.length && this.u8[e] !== 0) e++;
    let s = '';
    for (let i = this.o; i < e; i++) s += String.fromCharCode(this.u8[i]!);
    this.o = Math.min(e + 1, this.u8.length);
    return s;
  }
  f32s(n: number) {
    this.need(n * 4);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = this.dv.getFloat32(this.o + i * 4, true);
    this.o += n * 4;
    return out;
  }
  i32s(n: number) {
    this.need(n * 4);
    const out = new Int32Array(n);
    for (let i = 0; i < n; i++) out[i] = this.dv.getInt32(this.o + i * 4, true);
    this.o += n * 4;
    return out;
  }
  count(max = 1 << 26) { const n = this.i32(); if (n < 0 || n > max) throw new Error(`MSH: неверное число элементов (${n})`); return n; }
}

function header(r: Reader) {
  if (r.u8.length < 8 || r.i32() !== MSH_MAGIC) throw new Error('MSH: неверная сигнатура');
  const v = r.i32();
  if (v !== 7) throw new Error(`MSH: версия ${v} не поддержана (нужна 7)`);
}

function animation(r: Reader): MshAnimation {
  const name = r.str(), length = r.f32(), nt = r.count(1 << 16), tracks: MshTrack[] = [];
  for (let t = 0; t < nt; t++) {
    const tn = r.str(), flags = r.i16(), nk = r.count(1 << 20), keys: MshKey[] = [];
    for (let k = 0; k < nk; k++) {
      const time = r.f32(), tr = [r.f32(), r.f32(), r.f32()], q = [r.f32(), r.f32(), r.f32(), r.f32()];
      keys.push({ time, t: tr, q });
    }
    tracks.push({ name: tn, flags, keys });
  }
  return { name, length, tracks };
}

export function readMsh(u8: Uint8Array): MshFile {
  const r = new Reader(u8);
  header(r);
  const nSub = r.count(1 << 16);
  r.count(1 << 16); // animation count (repeated before the animations)
  const hasSkeleton = r.bool();
  const bones: MshBone[] = [];
  const bone = (parent: number) => {
    const name = r.str();
    r.str(); // sid
    const m = r.f32s(16), nc = r.count(1 << 16), me = bones.length;
    bones.push({ name, parent, m });
    for (let i = 0; i < nc; i++) bone(me);
  };
  if (hasSkeleton) { const n = r.count(1 << 16); for (let i = 0; i < n; i++) bone(-1); }
  const nodes: MshNode[] = [];
  const node = (parent: number) => {
    const name = r.str(), m = r.f32s(16), flags = r.i32(), nc = r.count(1 << 16), me = nodes.length;
    nodes.push({ name, parent, m, flags });
    for (let i = 0; i < nc; i++) node(me);
  };
  { const n = r.count(1 << 16); for (let i = 0; i < n; i++) node(-1); }

  const submeshes: MshSubmesh[] = [];
  for (let s = 0; s < nSub; s++) {
    const name = r.str(), material = r.str(), m = r.f32s(16), scale = Array.from(r.f32s(3)), collide = r.bool();
    const nc = r.count(1 << 16);
    for (let i = 0; i < nc; i++) { r.i16(); r.f32s(16); r.f32s(3); r.bool(); }
    const np = r.count();
    const pairs = { vtx: new Int32Array(np), bone: new Int32Array(np), weight: new Float32Array(np) };
    for (let i = 0; i < np; i++) { pairs.vtx[i] = r.i32(); pairs.bone[i] = r.i32(); pairs.weight[i] = r.f32(); }
    const vertexCount = r.count(), nTypes = r.count(64), arrays: MshArray[] = [];
    for (let i = 0; i < nTypes; i++) {
      const type = r.i16(), format = r.i16();
      r.i32(); // program variable
      const elements = r.count(16), n = vertexCount * elements;
      let data: MshArray['data'];
      if (format === 0) data = r.f32s(n);
      else if (format === 1) data = r.i32s(n);
      else if (format === 2) { r.need(n); data = u8.slice(r.o, r.o + n); r.o += n; }
      else throw new Error(`MSH: неизвестный формат вершин ${format}`);
      arrays.push({ type, format, elements, data });
    }
    const indices = r.i32s(r.count());
    submeshes.push({ name, material, m, scale, collide, pairs, vertexCount, arrays, indices });
  }
  const animations: MshAnimation[] = [];
  if (r.o < u8.length) { const n = r.count(1 << 12); for (let i = 0; i < n; i++) animations.push(animation(r)); }
  return { bones, nodes, submeshes, animations };
}

/** .anm: the MSH header and one animation. */
export function readAnm(u8: Uint8Array): MshAnimation {
  const r = new Reader(u8);
  header(r);
  return animation(r);
}

export const isMsh = (h: Uint8Array) => h.length >= 8 && h[0] === 0x69 && h[1] === 0x45 && h[2] === 0x03 && h[3] === 0x76;
