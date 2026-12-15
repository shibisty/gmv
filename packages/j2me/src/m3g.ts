// M3G — the JSR-184 (Mobile 3D Graphics API) file format: «JSR184» identifier, sections (optionally zlib) of
// objects; each object is serialised with its class chain (Object3D → Transformable → Node → Group / Mesh / …),
// references are 1-based object indices. Spec: JSR-184 1.1, "File format".
import { inflateZlib } from '@gmvjs/core/codecs/zlib';

export const M3G_ID = [0xab, 0x4a, 0x53, 0x52, 0x31, 0x38, 0x34, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
export const isM3G = (h: Uint8Array): boolean => h.length >= 12 && M3G_ID.every((b, i) => h[i] === b);

/**
 * An M3G file without its 12-byte identifier (Qplaze: Nanowarrior, HOW Sandstorm): starts with the uncompressed
 * header section (scheme 0, total and unpacked sizes, then the Header object of 12+ bytes, version 1.0).
 */
export function isHeadlessM3G(u8: Uint8Array): boolean {
  if (u8.length < 30 || u8[0] !== 0) return false;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const total = dv.getUint32(1, true), size = dv.getUint32(5, true);
  return total >= 26 && total <= u8.length && size === total - 13 && u8[9] === T.Header && u8[14] === 1 && u8[15] === 0;
}

/**
 * M3G files embedded in a container (Gameloft packs, resource bundles): every «JSR184» identifier whose header
 * object gives the total file size (the header section is uncompressed by the specification).
 */
export function findM3G(u8: Uint8Array): Array<{ offset: number; size: number }> {
  const out: Array<{ offset: number; size: number }> = [];
  for (let i = u8.indexOf(0xab); i >= 0 && i + 33 <= u8.length; i = u8.indexOf(0xab, i + 1)) {
    if (!M3G_ID.every((b, k) => u8[i + k] === b) || u8[i + 12] !== 0 || u8[i + 21] !== T.Header) continue;
    const size = u8[i + 29]! | (u8[i + 30]! << 8) | (u8[i + 31]! << 16) | (u8[i + 32]! << 24);
    if (size < 33 || i + size > u8.length) continue;
    out.push({ offset: i, size });
    i += size - 1;
  }
  return out;
}

export const T = {
  Header: 0, AnimationController: 1, AnimationTrack: 2, Appearance: 3, Background: 4, Camera: 5, CompositingMode: 6, Fog: 7,
  PolygonMode: 8, Group: 9, Image2D: 10, TriangleStripArray: 11, Light: 12, Material: 13, Mesh: 14, MorphingMesh: 15,
  SkinnedMesh: 16, Texture2D: 17, Sprite: 18, KeyframeSequence: 19, VertexArray: 20, VertexBuffer: 21, World: 22, ExternalReference: 255,
} as const;
export const TYPE_NAME: Record<number, string> = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k]));

/** Animated properties (AnimationTrack.propertyID). */
export const PROP = { ALPHA: 256, COLOR: 258, DIFFUSE_COLOR: 261, MORPH_WEIGHTS: 266, ORIENTATION: 268, SCALE: 270, TRANSLATION: 275, VISIBILITY: 276 } as const;

export interface O3D { type: number; index: number; userID: number; tracks: number[] }
export interface TransformableO extends O3D {
  /** Translation, scale, orientation (angle in degrees, axis). */
  tr: number[]; sc: number[]; angle: number; axis: number[];
  /** General 4×4, row-major (as in the file), or null. */
  matrix: number[] | null;
}
export interface NodeO extends TransformableO { render: boolean; alpha: number }
export interface GroupO extends NodeO { children: number[] }
export interface MeshO extends NodeO { vertexBuffer: number; submeshes: Array<{ indices: number; appearance: number }>;
  /** SkinnedMesh: skeleton group and per-range bone references. */
  skeleton?: number; bones?: Array<{ node: number; first: number; count: number; weight: number }> }
export interface SpriteO extends NodeO { image: number; appearance: number; scaled: boolean; crop: number[] }
export interface Image2DO extends O3D { format: number; width: number; height: number; palette: Uint8Array; pixels: Uint8Array }
export interface Texture2DO extends TransformableO { image: number; blending: number; wrapS: number; wrapT: number }
export interface AppearanceO extends O3D { layer: number; compositing: number; polygonMode: number; material: number; textures: number[] }
export interface CompositingO extends O3D { blending: number; alphaThreshold: number; depthWrite: boolean }
export interface PolygonModeO extends O3D { culling: number; twoSided: boolean }
export interface MaterialO extends O3D { diffuse: number[]; vertexColors: boolean }
export interface VertexArrayO extends O3D { componentSize: number; componentCount: number; vertexCount: number; values: Int16Array | Int8Array }
export interface VertexBufferO extends O3D { defaultColor: number[]; positions: number; posBias: number[]; posScale: number; normals: number; colors: number;
  texcoords: Array<{ array: number; bias: number[]; scale: number }> }
export interface TriStripO extends O3D { indices: Uint32Array; strips: number[] }
export interface KeySeqO extends O3D { interpolation: number; repeat: number; duration: number; first: number; last: number; components: number;
  times: Uint32Array; values: Float32Array }
export interface TrackO extends O3D { sequence: number; controller: number; property: number }
export interface ControllerO extends O3D { speed: number; weight: number; start: number; end: number; refSeq: number; refWorld: number }
export interface WorldO extends GroupO { camera: number; background: number }

export type M3GObject = O3D | TransformableO | NodeO | GroupO | MeshO | SpriteO | Image2DO | Texture2DO | AppearanceO | CompositingO
  | PolygonModeO | MaterialO | VertexArrayO | VertexBufferO | TriStripO | KeySeqO | TrackO | ControllerO | WorldO;

export interface M3GFile {
  version: string;
  authoring: string;
  /** objects[i] has index i (index 0 is null; 1 is the header). */
  objects: Array<M3GObject | undefined>;
  externals: string[];
}

class R {
  o = 0;
  readonly dv: DataView;
  constructor(readonly u8: Uint8Array, readonly end = u8.length) { this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  need(n: number) { if (this.o + n > this.end) throw new Error('M3G: объект обрезан'); }
  u8v() { this.need(1); return this.u8[this.o++]!; }
  i8v() { this.need(1); return this.dv.getInt8(this.o++); }
  bool() { return this.u8v() !== 0; }
  u16() { this.need(2); const v = this.dv.getUint16(this.o, true); this.o += 2; return v; }
  i16() { this.need(2); const v = this.dv.getInt16(this.o, true); this.o += 2; return v; }
  u32() { this.need(4); const v = this.dv.getUint32(this.o, true); this.o += 4; return v; }
  i32() { this.need(4); const v = this.dv.getInt32(this.o, true); this.o += 4; return v; }
  f32() { this.need(4); const v = this.dv.getFloat32(this.o, true); this.o += 4; return v; }
  f32s(n: number) { const a: number[] = []; for (let i = 0; i < n; i++) a.push(this.f32()); return a; }
  rgb() { return [this.u8v() / 255, this.u8v() / 255, this.u8v() / 255]; }
  rgba() { return [this.u8v() / 255, this.u8v() / 255, this.u8v() / 255, this.u8v() / 255]; }
  str() { let e = this.o; while (e < this.end && this.u8[e]) e++; const s = new TextDecoder().decode(this.u8.subarray(this.o, e)); this.o = Math.min(e + 1, this.end); return s; }
  bytes() { const n = this.u32(); this.need(n); const b = this.u8.slice(this.o, this.o + n); this.o += n; return b; }
  idxs() { const n = this.u32(); if (n > 1e6) throw new Error('M3G: неверное число ссылок'); const a: number[] = []; for (let i = 0; i < n; i++) a.push(this.u32()); return a; }
}

function object3d(r: R, type: number, index: number): O3D {
  const userID = r.u32(), tracks = r.idxs(), nParams = r.u32();
  for (let i = 0; i < nParams; i++) { r.u32(); r.bytes(); }
  return { type, index, userID, tracks };
}
function transformable(r: R, type: number, index: number): TransformableO {
  const b = object3d(r, type, index);
  let tr = [0, 0, 0], sc = [1, 1, 1], angle = 0, axis = [0, 0, 1], matrix: number[] | null = null;
  if (r.bool()) { tr = r.f32s(3); sc = r.f32s(3); angle = r.f32(); axis = r.f32s(3); }
  if (r.bool()) matrix = r.f32s(16);
  return { ...b, tr, sc, angle, axis, matrix };
}
function node(r: R, type: number, index: number): NodeO {
  const b = transformable(r, type, index);
  const render = r.bool();
  r.bool(); // picking
  const alpha = r.u8v() / 255;
  r.i32(); // scope
  if (r.bool()) { r.u8v(); r.u8v(); r.u32(); r.u32(); }
  return { ...b, render, alpha };
}
function group(r: R, type: number, index: number): GroupO { const b = node(r, type, index); return { ...b, children: r.idxs() }; }
function mesh(r: R, type: number, index: number): MeshO {
  const b = node(r, type, index), vertexBuffer = r.u32(), n = r.u32(), submeshes: MeshO['submeshes'] = [];
  for (let i = 0; i < n; i++) submeshes.push({ indices: r.u32(), appearance: r.u32() });
  return { ...b, vertexBuffer, submeshes };
}

function readObject(r: R, type: number, index: number): M3GObject | undefined {
  switch (type) {
    case T.AnimationController: { const b = object3d(r, type, index); return { ...b, speed: r.f32(), weight: r.f32(), start: r.i32(), end: r.i32(), refSeq: r.f32(), refWorld: r.i32() } as ControllerO; }
    case T.AnimationTrack: { const b = object3d(r, type, index); return { ...b, sequence: r.u32(), controller: r.u32(), property: r.u32() } as TrackO; }
    case T.Appearance: {
      const b = object3d(r, type, index), layer = r.i8v(), compositing = r.u32();
      r.u32(); // fog
      const polygonMode = r.u32(), material = r.u32();
      return { ...b, layer, compositing, polygonMode, material, textures: r.idxs() } as AppearanceO;
    }
    case T.CompositingMode: {
      const b = object3d(r, type, index);
      r.bool(); const depthWrite = r.bool(); r.bool(); r.bool();
      const blending = r.u8v(), alphaThreshold = r.u8v() / 255;
      return { ...b, blending, alphaThreshold, depthWrite } as CompositingO;
    }
    case T.PolygonMode: { const b = object3d(r, type, index), culling = r.u8v(); r.u8v(); r.u8v(); const twoSided = r.bool(); return { ...b, culling, twoSided } as PolygonModeO; }
    case T.Material: {
      const b = object3d(r, type, index);
      r.rgb(); const diffuse = r.rgba(); r.rgb(); r.rgb(); r.f32();
      return { ...b, diffuse, vertexColors: r.bool() } as MaterialO;
    }
    case T.Group: return group(r, type, index);
    case T.World: { const g = group(r, type, index); return { ...g, camera: r.u32(), background: r.u32() } as WorldO; }
    case T.Mesh: return mesh(r, type, index);
    case T.SkinnedMesh: {
      const m = mesh(r, type, index), skeleton = r.u32(), n = r.u32(), bones: NonNullable<MeshO['bones']> = [];
      for (let i = 0; i < n; i++) bones.push({ node: r.u32(), first: r.u32(), count: r.u32(), weight: r.i32() });
      return { ...m, skeleton, bones };
    }
    case T.MorphingMesh: return mesh(r, type, index); // morph targets are ignored: the base shape is drawn
    case T.Sprite: { const b = node(r, type, index); return { ...b, image: r.u32(), appearance: r.u32(), scaled: r.bool(), crop: [r.i32(), r.i32(), r.i32(), r.i32()] } as SpriteO; }
    case T.Camera: case T.Light: return node(r, type, index);
    case T.Image2D: {
      const b = object3d(r, type, index), format = r.u8v(), mutable = r.bool(), width = r.u32(), height = r.u32();
      let palette = new Uint8Array(0), pixels = new Uint8Array(0);
      if (!mutable) { palette = r.bytes(); pixels = r.bytes(); }
      return { ...b, format, width, height, palette, pixels } as Image2DO;
    }
    case T.Texture2D: {
      const b = transformable(r, type, index), image = r.u32();
      r.rgb(); const blending = r.u8v(), wrapS = r.u8v(), wrapT = r.u8v();
      return { ...b, image, blending, wrapS, wrapT } as Texture2DO;
    }
    case T.KeyframeSequence: {
      const b = object3d(r, type, index), interpolation = r.u8v(), repeat = r.u8v(), encoding = r.u8v();
      const duration = r.u32(), first = r.u32(), last = r.u32(), components = r.u32(), n = r.u32();
      if (components > 64 || n > 1e6) throw new Error('M3G: неверная KeyframeSequence');
      const times = new Uint32Array(n), values = new Float32Array(n * components);
      if (encoding === 0) for (let k = 0; k < n; k++) { times[k] = r.u32(); for (let c = 0; c < components; c++) values[k * components + c] = r.f32(); }
      else {
        const bias = r.f32s(components), scale = r.f32s(components), max = encoding === 1 ? 255 : 65535;
        for (let k = 0; k < n; k++) { times[k] = r.u32(); for (let c = 0; c < components; c++) values[k * components + c] = bias[c]! + scale[c]! * (encoding === 1 ? r.u8v() : r.u16()) / max; }
      }
      return { ...b, interpolation, repeat, duration, first, last, components, times, values } as KeySeqO;
    }
    case T.VertexArray: {
      const b = object3d(r, type, index), componentSize = r.u8v(), componentCount = r.u8v(), encoding = r.u8v(), vertexCount = r.u16();
      const n = componentCount * vertexCount, values = componentSize === 1 ? new Int8Array(n) : new Int16Array(n);
      for (let i = 0; i < n; i++) values[i] = componentSize === 1 ? r.i8v() : r.i16();
      // delta encoding: each vertex adds to the previous one (wrapping in the component size)
      if (encoding === 1) for (let v = 1; v < vertexCount; v++) for (let c = 0; c < componentCount; c++) values[v * componentCount + c] = values[v * componentCount + c]! + values[(v - 1) * componentCount + c]!;
      return { ...b, componentSize, componentCount, vertexCount, values } as VertexArrayO;
    }
    case T.VertexBuffer: {
      const b = object3d(r, type, index), defaultColor = r.rgba(), positions = r.u32(), posBias = r.f32s(3), posScale = r.f32(), normals = r.u32(), colors = r.u32();
      const n = r.u32(), texcoords: VertexBufferO['texcoords'] = [];
      for (let i = 0; i < n; i++) texcoords.push({ array: r.u32(), bias: r.f32s(3), scale: r.f32() });
      return { ...b, defaultColor, positions, posBias, posScale, normals, colors, texcoords } as VertexBufferO;
    }
    case T.TriangleStripArray: {
      const b = object3d(r, type, index), enc = r.u8v();
      let indices: Uint32Array;
      if (enc < 128) {
        const start = enc === 0 ? r.u32() : enc === 1 ? r.u8v() : r.u16();
        const strips = r.idxs(), total = strips.reduce((s, x) => s + x, 0);
        indices = new Uint32Array(total);
        for (let i = 0; i < total; i++) indices[i] = start + i;
        return { ...b, indices, strips } as TriStripO;
      }
      const n = r.u32();
      if (n > 1e7) throw new Error('M3G: неверный TriangleStripArray');
      indices = new Uint32Array(n);
      for (let i = 0; i < n; i++) indices[i] = enc === 128 ? r.u32() : enc === 129 ? r.u8v() : r.u16();
      return { ...b, indices, strips: r.idxs() } as TriStripO;
    }
    case T.Background: case T.Fog: return object3d(r, type, index);
    default: return undefined;
  }
}

export async function readM3G(buf: Uint8Array): Promise<M3GFile> {
  if (!isM3G(buf)) throw new Error('Не M3G (нет идентификатора «JSR184»)');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const objects: M3GFile['objects'] = [undefined];
  const externals: string[] = [];
  let version = '', authoring = '';
  for (let p = 12; p + 9 <= buf.length;) {
    const scheme = buf[p]!, total = dv.getUint32(p + 1, true), uncompressed = dv.getUint32(p + 5, true);
    if (total < 13 || p + total > buf.length) break;
    const raw = buf.subarray(p + 9, p + total - 4);
    const data = scheme === 1 ? await inflateZlib(raw) : raw;
    if (scheme === 1 && data.length !== uncompressed) throw new Error('M3G: размер распакованной секции не совпадает');
    for (let q = 0; q + 5 <= data.length;) {
      const type = data[q]!, len = new DataView(data.buffer, data.byteOffset + q + 1, 4).getUint32(0, true);
      const start = q + 5, end = start + len;
      if (end > data.length) throw new Error('M3G: объект выходит за секцию');
      const r = new R(data, end);
      r.o = start;
      const index = objects.length;
      if (type === T.Header) { const v = [r.u8v(), r.u8v()]; version = v.join('.'); r.bool(); r.u32(); r.u32(); authoring = r.str(); objects.push({ type, index, userID: 0, tracks: [] }); }
      else if (type === T.ExternalReference) { externals.push(r.str()); objects.push({ type, index, userID: 0, tracks: [], uri: externals[externals.length - 1] } as O3D); }
      else {
        let o: M3GObject | undefined;
        try { o = readObject(r, type, index); } catch { o = undefined; }
        objects.push(o ?? { type, index, userID: 0, tracks: [] });
      }
      q = end;
    }
    p += total;
  }
  return { version, authoring, objects, externals };
}
