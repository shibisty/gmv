// StaticMesh of cooked UE5 packages: the native part after the properties — strip flags, body setup, render data with
// LODs: sections (material index, index range) and vertex buffers (positions, packed tangents, UVs, colors) stored
// inline or in bulk data. Nanite data is skipped: the fallback LOD meshes are what is read.
import { Reader } from './props';
import { readBulk, loadBulk, type BulkReader } from './texture';
import type { ZenPackage } from './zen';

export class MeshError extends Error {}
const fail = (what: string): never => { throw new MeshError(`StaticMesh UE5: ${what}`); };

export interface MeshSection { material: number; firstIndex: number; triangles: number; minVertex: number; maxVertex: number }

export interface MeshLod {
  sections: MeshSection[];
  vertexCount: number;
  /** Positions, cm, UE axes (X forward, Y right, Z up). */
  pos: Float32Array;
  nor: Float32Array;
  /** UV channels, 2 floats per vertex each. */
  uvs: Float32Array[];
  colors: Uint8Array | null;
  indices: Uint16Array | Uint32Array;
}

export interface UeStaticMesh { lods: MeshLod[]; lodCount: number }


/** TBulkArray: i32 element size, i32 count, data. */
function bulkArray(r: Reader): { size: number; count: number; data: Uint8Array } {
  const size = r.i32(), count = r.i32();
  if (size < 0 || count < 0 || size * count > r.end - r.p) fail(`массив ${size}×${count}`);
  return { size, count, data: r.bytes(size * count) };
}

const half = (h: number) => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
};

function serializeBuffers(r: Reader): Omit<MeshLod, 'sections'> {
  r.u16(); // strip flags
  // positions
  const stride = r.i32(), nv = r.i32();
  if (stride !== 12) fail(`шаг позиций ${stride}`);
  const pa = bulkArray(r);
  if (pa.count !== nv) fail('число вершин');
  const pos = new Float32Array(pa.data.slice().buffer);
  // tangents and UVs
  r.u16();
  const nuv = r.i32(), nv2 = r.i32(), fullUv = r.bool32(), hiTangent = r.bool32();
  if (nv2 !== nv) fail('число вершин в буфере UV');
  const ta = bulkArray(r);
  const nor = new Float32Array(nv * 3);
  const dv = new DataView(ta.data.buffer, ta.data.byteOffset, ta.data.byteLength);
  for (let i = 0; i < nv; i++) {
    if (hiTangent) { const o = i * 16 + 8; for (let k = 0; k < 3; k++) nor[i * 3 + k] = dv.getInt16(o + k * 2, true) / 32767; }
    else { const o = i * 8 + 4; for (let k = 0; k < 3; k++) nor[i * 3 + k] = dv.getInt8(o + k) / 127; }
  }
  const ua = bulkArray(r);
  const uvs: Float32Array[] = Array.from({ length: nuv }, () => new Float32Array(nv * 2));
  const udv = new DataView(ua.data.buffer, ua.data.byteOffset, ua.data.byteLength);
  const per = nuv * (fullUv ? 8 : 4);
  for (let i = 0; i < nv; i++)
    for (let c = 0; c < nuv; c++)
      for (let k = 0; k < 2; k++) {
        const o = i * per + c * (fullUv ? 8 : 4) + k * (fullUv ? 4 : 2);
        uvs[c]![i * 2 + k] = fullUv ? udv.getFloat32(o, true) : half(udv.getUint16(o, true));
      }
  // vertex colors
  r.u16();
  r.i32();
  const nc = r.i32();
  const colors = nc > 0 ? bulkArray(r).data.slice() : null;
  // indices
  const is32 = r.bool32();
  const ia = bulkArray(r);
  r.bool32(); // bShouldExpandTo32Bit
  const ib = ia.data.slice().buffer;
  const indices = is32 ? new Uint32Array(ib) : new Uint16Array(ib);
  return { vertexCount: nv, pos, nor, uvs, colors, indices };
}

/** Read the native part of a StaticMesh export (r right after the properties); only the first usable LOD is decoded. */
export async function readStaticMesh(r: Reader, pkg: ZenPackage, read: BulkReader): Promise<UeStaticMesh> {
  if (r.bool32()) r.bytes(16); // object GUID
  r.u16();
  if (!r.bool32()) fail('меш не cooked');
  r.i32(); r.i32(); // BodySetup, NavCollision
  r.bytes(16); // lighting GUID
  const sockets = r.i32();
  r.bytes(sockets * 4);
  const lodCount = r.i32();
  if (lodCount < 0 || lodCount > 16) fail(`LOD ${lodCount}`);
  const lods: MeshLod[] = [];
  for (let l = 0; l < lodCount && !lods.length; l++) {
    r.u16();
    const ns = r.i32();
    if (ns < 0 || ns > 4096) fail(`секций ${ns}`);
    const sections: MeshSection[] = [];
    for (let s = 0; s < ns; s++) {
      sections.push({ material: r.i32(), firstIndex: r.i32(), triangles: r.i32(), minVertex: r.i32(), maxVertex: r.i32() });
      r.bytes(5 * 4); // collision, shadow, force opaque, ray tracing, distance field lighting
    }
    r.f32(); // MaxDeviation
    const cookedOut = r.bool32(), inlined = r.bool32();
    if (cookedOut) continue;
    // S.T.A.L.K.E.R. 2 writes one more u32 here; the buffers start with strip flags followed by the position stride 12
    if (inlined && r.p + 10 <= r.end && r.d.getUint32(r.p + 2, true) !== 12 && r.d.getUint32(r.p + 6, true) === 12) r.u32();
    if (inlined) lods.push({ sections, ...serializeBuffers(r) });
    else {
      const ref = readBulk(r, pkg.bulk);
      if (!ref) continue;
      const data = await loadBulk(ref, read);
      lods.push({ sections, ...serializeBuffers(new Reader(data, 0, data.length, pkg.names)) });
    }
  }
  if (!lods.length) fail('нет LOD с геометрией');
  return { lods, lodCount };
}
