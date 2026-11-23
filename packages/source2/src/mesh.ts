// Source 2 render meshes: vertex/index buffers (MVTX/MIDX blocks, meshopt and ZSTD, or inline m_pData), draw calls → Mesh.
import { decompress as zstd } from 'fzstd';
import type { Mesh } from '@gmvjs/core/types';
import { decodeIndexBuffer, decodeVertexBuffer } from './meshopt';
import { kvArr, kvNum, kvNums, kvObj, kvStr, readResource, type Resource } from './resource';
import type { KV } from './kv3';

interface Field { name: string; index: number; format: number; offset: number; semantic: string }
interface Buffer { count: number; stride: number; fields: Field[]; data: Uint8Array }

const DXGI = { RGBA32F: 2, RGB32F: 6, RGBA16F: 10, RG32F: 16, RGBA8: 28, RG16F: 34, RG16UN: 35, RG16SN: 37, R32U: 42, R32F: 41 } as const;

function half(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
}

function blobOrString(v: KV | undefined): string {
  if (typeof v === 'string') return v;
  if (v instanceof Uint8Array) { let e = v.indexOf(0); if (e < 0) e = v.length; return new TextDecoder().decode(v.subarray(0, e)); }
  return '';
}

function readBuffer(res: Resource, d: Record<string, KV>, vertex: boolean): Buffer {
  const count = kvNum(d.m_nElementCount), stride = kvNum(d.m_nElementSizeInBytes);
  const fields: Field[] = kvArr(d.m_inputLayoutFields).map((f) => { const o = kvObj(f)!; return { name: blobOrString(o.m_pSemanticName).toUpperCase(), index: kvNum(o.m_nSemanticIndex), format: kvNum(o.m_Format), offset: kvNum(o.m_nOffset), semantic: blobOrString(o.m_szShaderSemantic) }; });
  let raw: Uint8Array;
  const inline = d.m_pData;
  let meshopt = kvNum(d.m_bMeshoptCompressed) === 1, zs = kvNum(d.m_bCompressedZSTD) === 1;
  if (inline instanceof Uint8Array) { raw = inline; meshopt = raw.length !== count * stride; zs = false; }
  else {
    const b = res.blocks[kvNum(d.m_nBlockIndex, -1)];
    if (!b) throw new Error('Source 2: нет блока буфера');
    raw = res.u8.subarray(b.offset, b.offset + b.size);
  }
  if (kvNum(d.m_bCompressedZ3) === 1) throw new Error('Source 2: сжатие Z3 не поддерживается');
  if (zs && raw.length) raw = zstd(raw);
  let data: Uint8Array;
  if (!meshopt) data = raw;
  else if (vertex) data = decodeVertexBuffer(count, stride, raw);
  else {
    if (kvNum(d.m_bMeshoptIndexSequence) === 1) throw new Error('Source 2: индексная последовательность meshopt не поддерживается');
    const ib = decodeIndexBuffer(count, stride === 4 ? 4 : 2, raw);
    data = new Uint8Array(ib.buffer, ib.byteOffset, ib.byteLength);
  }
  return { count, stride, fields, data };
}

/** Binary VBIB / MBUF block (older compiled meshes): vertex and index buffer descriptions with their data. */
export function readBinaryVbib(res: Resource, index: number): { vbs: Buffer[]; ibs: Buffer[] } | null {
  const b = res.blocks[index];
  if (!b || b.size < 16) return null;
  const dv = res.dv, u8 = res.u8, o = b.offset;
  const list = (at: number, n: number, vertex: boolean): Buffer[] => {
    const out: Buffer[] = [];
    for (let i = 0; i < n; i++) {
      const e = at + i * 24;
      const count = dv.getUint32(e, true), sz = dv.getInt32(e + 4, true), stride = sz & 0x3ffffff;
      const meshopt = (sz & 0x4000000) === 0, zs = (sz & 0x8000000) !== 0;
      const aOff = e + 8 + dv.getUint32(e + 8, true), aN = dv.getUint32(e + 12, true);
      const dOff = e + 16 + dv.getUint32(e + 16, true), total = dv.getInt32(e + 20, true);
      const fields: Field[] = [];
      for (let k = 0; k < aN; k++) {
        const fo = aOff + k * 56;
        let name = '';
        for (let p = fo; p < fo + 32 && u8[p]; p++) name += String.fromCharCode(u8[p]!);
        fields.push({ name: name.toUpperCase(), index: dv.getInt32(fo + 32, true), format: dv.getUint32(fo + 36, true), offset: dv.getUint32(fo + 40, true), semantic: '' });
      }
      let raw = u8.subarray(dOff, dOff + total);
      let data: Uint8Array;
      if (count * stride > total) {
        if (zs) raw = zstd(raw);
        if (!meshopt) data = raw;
        else if (vertex) data = decodeVertexBuffer(count, stride, raw);
        else { const ib = decodeIndexBuffer(count, stride === 4 ? 4 : 2, raw); data = new Uint8Array(ib.buffer, ib.byteOffset, ib.byteLength); }
      } else data = raw;
      out.push({ count, stride, fields, data });
    }
    return out;
  };
  return {
    vbs: list(o + dv.getUint32(o, true), dv.getUint32(o + 4, true), true),
    ibs: list(o + 8 + dv.getUint32(o + 8, true), dv.getUint32(o + 12, true), false),
  };
}

/** Normals from the CS2 packed tangent frame (R32_UINT). */
function unpackFrame2(p: number, out: Float32Array, o: number) {
  let x = (((p >>> 12) & 0x3ff) / 1023) * 2 - 1, y = (((p >>> 22) & 0x3ff) / 1023) * 2 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y), nz = Math.min(Math.max(-z, 0), 1);
  x += x >= 0 ? -nz : nz; y += y >= 0 ? -nz : nz;
  const l = Math.hypot(x, y, z) || 1;
  out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
}
/** Normals from the older RGBA8 compressed frame. */
function unpackFrame1(bx: number, by: number, out: Float32Array, o: number) {
  let x = bx - 128, y = by - 128;
  const zsb = x < 0 ? 1 : 0, tsb = y < 0 ? 1 : 0, zs = 1 - 2 * zsb, ts = 1 - 2 * tsb;
  x = x * zs - zsb - 64; y = y * ts - tsb - 64;
  const xsb = x < 0 ? 1 : 0, ysb = y < 0 ? 1 : 0, xs = 1 - 2 * xsb, ys = 1 - 2 * ysb;
  x = (x * xs - xsb) / 63; y = (y * ys - ysb) / 63;
  const z = 1 - x - y, l = 1 / Math.sqrt(x * x + y * y + z * z);
  out[o] = x * l * xs; out[o + 1] = y * l * ys; out[o + 2] = z * l * zs;
}

interface Attribs { pos: Float32Array; nor: Float32Array; uv: Float32Array; uv2: Float32Array | null; color: Uint8Array | null; bone: Float32Array | null; weight: Float32Array | null }
/** Vertex attributes of n vertices; each stream is a buffer with the index of its first vertex (a draw call may bind several). */
function attributes(streams: Array<{ b: Buffer; first: number }>, n: number): Attribs {
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let color: Uint8Array | null = null;
  const find = (name: string, idx = 0) => { for (const s of streams) { const f = s.b.fields.find((x) => x.name === name && x.index === idx); if (f) return { ...s, f, dv: new DataView(s.b.data.buffer, s.b.data.byteOffset, s.b.data.byteLength) }; } return null; };
  const P = find('POSITION'), N = find('NORMAL'), T = find('TEXCOORD'), C = find('COLOR') ?? find('VERTEXPAINTTINTCOLOR');
  // lightmap coordinates: a map-compiled texcoord that no shader semantic names (CS2: texcoord 3, R16G16_UNORM)
  let L: ReturnType<typeof find> = null;
  for (const s of streams) { const f = s.b.fields.find((x) => x.name === 'TEXCOORD' && x.index > 0 && !x.semantic); if (f) { L = { ...s, f, dv: new DataView(s.b.data.buffer, s.b.data.byteOffset, s.b.data.byteLength) }; break; } }
  const uv2 = L ? new Float32Array(n * 2) : null;
  // skinning: up to 4 bone indices (local to the mesh, remapped by the model) and weights
  const BI = find('BLENDINDICES'), BW = find('BLENDWEIGHT');
  const bone = BI ? new Float32Array(n * 4) : null, weight = BI ? new Float32Array(n * 4) : null;
  for (let i = 0; i < n; i++) {
    if (P) { const o = (P.first + i) * P.b.stride + P.f.offset; for (let k = 0; k < 3; k++) pos[i * 3 + k] = P.dv.getFloat32(o + k * 4, true); }
    if (N) {
      const o = (N.first + i) * N.b.stride + N.f.offset;
      if (N.f.format === DXGI.R32U) unpackFrame2(N.dv.getUint32(o, true), nor, i * 3);
      else if (N.f.format === DXGI.RGBA8) unpackFrame1(N.b.data[o]!, N.b.data[o + 1]!, nor, i * 3);
      else if (N.f.format === DXGI.RGB32F || N.f.format === DXGI.RGBA32F) for (let k = 0; k < 3; k++) nor[i * 3 + k] = N.dv.getFloat32(o + k * 4, true);
      else nor[i * 3 + 2] = 1;
    } else nor[i * 3 + 2] = 1;
    if (T) {
      const o = (T.first + i) * T.b.stride + T.f.offset, dv = T.dv, fm = T.f.format;
      if (fm === DXGI.RG32F) { uv[i * 2] = dv.getFloat32(o, true); uv[i * 2 + 1] = dv.getFloat32(o + 4, true); }
      else if (fm === DXGI.RG16F) { uv[i * 2] = half(dv.getUint16(o, true)); uv[i * 2 + 1] = half(dv.getUint16(o + 2, true)); }
      else if (fm === DXGI.RG16SN) { uv[i * 2] = dv.getInt16(o, true) / 32767; uv[i * 2 + 1] = dv.getInt16(o + 2, true) / 32767; }
      else if (fm === DXGI.RG16UN) { uv[i * 2] = dv.getUint16(o, true) / 65535; uv[i * 2 + 1] = dv.getUint16(o + 2, true) / 65535; }
    }
    if (L && uv2) {
      const o = (L.first + i) * L.b.stride + L.f.offset, dv = L.dv, fm = L.f.format;
      if (fm === DXGI.RG16UN) { uv2[i * 2] = dv.getUint16(o, true) / 65535; uv2[i * 2 + 1] = dv.getUint16(o + 2, true) / 65535; }
      else if (fm === DXGI.RG16F) { uv2[i * 2] = half(dv.getUint16(o, true)); uv2[i * 2 + 1] = half(dv.getUint16(o + 2, true)); }
      else if (fm === DXGI.RG32F) { uv2[i * 2] = dv.getFloat32(o, true); uv2[i * 2 + 1] = dv.getFloat32(o + 4, true); }
    }
    if (C && C.f.format === DXGI.RGBA8) { const o = (C.first + i) * C.b.stride + C.f.offset; color ??= new Uint8Array(n * 4); color.set(C.b.data.subarray(o, o + 4), i * 4); }
  }
  if (BI && bone && weight) {
    for (let i = 0; i < n; i++) {
      const o = (BI.first + i) * BI.b.stride + BI.f.offset, dv = BI.dv;
      const ix = BI.f.format === 30 ? [dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3)]
        : BI.f.format === 38 || BI.f.format === 36 ? [dv.getInt16(o, true), dv.getInt16(o + 2, true), 0, 0]
          : BI.f.format === 12 || BI.f.format === 14 ? [dv.getUint16(o, true), dv.getUint16(o + 2, true), dv.getUint16(o + 4, true), dv.getUint16(o + 6, true)]
            : [0, 0, 0, 0];
      let w = [1, 0, 0, 0];
      if (BW) {
        const q = (BW.first + i) * BW.b.stride + BW.f.offset, d2 = BW.dv;
        if (BW.f.format === 28) w = [d2.getUint8(q) / 255, d2.getUint8(q + 1) / 255, d2.getUint8(q + 2) / 255, d2.getUint8(q + 3) / 255];
        else if (BW.f.format === 35) w = [d2.getUint16(q, true) / 65535, d2.getUint16(q + 2, true) / 65535, 0, 0];
        else if (BW.f.format === 11) w = [0, 1, 2, 3].map((k) => d2.getUint16(q + k * 2, true) / 65535);
      }
      const sum = w[0]! + w[1]! + w[2]! + w[3]! || 1;
      for (let k = 0; k < 4; k++) { bone[i * 4 + k] = ix[k]!; weight[i * 4 + k] = w[k]! / sum; }
    }
  }
  return { pos, nor, uv, uv2, color, bone, weight };
}

export interface DrawMesh extends Mesh { tint?: number[] }

/**
 * A render mesh (MDAT/DATA of a vmesh, CRenderMesh) plus its buffer description (CTRL entry or VBIB) → draw calls as meshes.
 * The array is indexed by draw call (aggregates refer to draw calls by number); skipped calls are holes.
 */
export function meshesFromRender(res: Resource, data: Record<string, KV>, vbib: Record<string, KV> | { vbs: Buffer[]; ibs: Buffer[] }, label: string, remap?: ArrayLike<number>): Array<DrawMesh | undefined> {
  const pre = 'vbs' in vbib && Array.isArray(vbib.vbs) ? (vbib as { vbs: Buffer[]; ibs: Buffer[] }) : null;
  const kvb = vbib as Record<string, KV>;
  const vbs = pre ? pre.vbs : kvArr(kvb.m_vertexBuffers).map((v) => readBuffer(res, kvObj(v)!, true));
  const ibs = pre ? pre.ibs : kvArr(kvb.m_indexBuffers).map((v) => readBuffer(res, kvObj(v)!, false));
  const out: Array<DrawMesh | undefined> = [];
  let k = 0;
  for (const so of kvArr(data.m_sceneObjects)) {
    for (const dcv of kvArr(kvObj(so)?.m_drawCalls)) {
      const dc = kvObj(dcv)!;
      const dk = k++;
      out.length = k;
      const prim = dc.m_nPrimitiveType;
      if (prim !== 'RENDER_PRIM_TRIANGLES' && prim !== 5) continue;
      const vbRefs = kvArr(dc.m_vertexBuffers).map((r) => kvObj(r)).filter((r) => !!r);
      const ibRef = kvObj(dc.m_indexBuffer);
      const ib = ibs[kvNum(ibRef?.m_hBuffer)];
      const binds = vbRefs.map((r) => ({ b: vbs[kvNum(r.m_hBuffer)]!, off: kvNum(r.m_nBindOffsetBytes) })).filter((x) => x.b);
      if (!binds.length || !ib) continue;
      const baseV = kvNum(dc.m_nBaseVertex), nV = kvNum(dc.m_nVertexCount), start = kvNum(dc.m_nStartIndex), nI = kvNum(dc.m_nIndexCount);
      const ibOff = kvNum(ibRef?.m_nBindOffsetBytes) / (ib.stride || 2);
      const idv = new DataView(ib.data.buffer, ib.data.byteOffset, ib.data.byteLength);
      // indices relative to the base vertex; find the actual vertex range used
      const raw = new Uint32Array(nI);
      let lo = Infinity, hi = -1;
      for (let i = 0; i < nI; i++) {
        const at = (ibOff + start + i) * ib.stride;
        const v = ib.stride === 4 ? idv.getUint32(at, true) : idv.getUint16(at, true);
        raw[i] = v; if (v < lo) lo = v; if (v > hi) hi = v;
      }
      if (hi < 0) continue;
      void nV;
      const n = hi - lo + 1;
      const streams = binds.map(({ b, off }) => ({ b, first: off / (b.stride || 1) + baseV + lo }));
      if (streams.some((s) => s.first + n > s.b.count)) continue;
      const a = attributes(streams, n);
      if (a.bone && remap) for (let i = 0; i < a.bone.length; i++) a.bone[i] = remap[a.bone[i]!] ?? 0;
      const indices = n > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
      for (let i = 0; i < nI; i++) indices[i] = raw[i]! - lo;
      const mat = kvStr(dc.m_material) || kvStr(dc.m_pMaterial);
      const tint = kvNums(dc.m_vTintColor);
      out[dk] = ({
        name: `${label} #${dk}`, texture: mat.replace(/^materials\//, '').replace(/\.vmat$/, ''), materialPaths: mat ? [mat.replace(/\.vmat$/, '') + '.vmat_c'] : [], ...(mat ? { material: mat.replace(/\.vmat$/, '') + '.vmat_c' } : {}),
        vertexCount: n, pos: a.pos, nor: a.nor, uv: a.uv, bone: a.bone ?? new Float32Array(0), weight: a.weight ?? new Float32Array(0), indices, skinned: !!a.bone,
        ...(a.color ? { vertexShade: a.color } : {}),
        ...(a.uv2 ? { uv2: a.uv2 } : {}),
        ...(tint.length >= 3 && (tint[0] !== 1 || tint[1] !== 1 || tint[2] !== 1) ? { tint } : {}),
      });
    }
  }
  return out;
}

/** Draw calls of one embedded mesh (CTRL entry `index`), indexed by draw call; null when the model has none. */
export function embeddedDraws(res: Resource, index = 0, label = 'mesh'): Array<DrawMesh | undefined> | null {
  const e = kvObj(kvArr(kvObj(res.kv('CTRL'))?.embedded_meshes)[index]);
  if (!e) return null;
  const md = kvObj(res.kvAt(kvNum(e.m_nDataBlock ?? e.data_block, -1)));
  if (!md) return null;
  const vi = kvNum(e.m_nVBIBBlock ?? e.vbib_block, -1);
  const vbib = vi >= 0 ? kvObj(res.kvAt(vi)) ?? readBinaryVbib(res, vi) ?? e : e;
  return meshesFromRender(res, md, vbib, kvStr(e.m_Name ?? e.name) || label);
}

/** a & b for 64-bit masks read as numbers: values beyond 2^53 are "all groups". */
function maskAnd(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a >= 2 ** 53 || b >= 2 ** 53) return true;
  return (BigInt(Math.max(0, a)) & BigInt(Math.max(0, b))) !== 0n;
}

/** Meshes of a compiled model (vmdl_c): embedded meshes (CTRL + MDAT) of the highest LOD, or referenced vmesh_c files. */
export async function modelMeshes(res: Resource, label: string, readPath: (p: string) => Promise<Uint8Array | null>): Promise<DrawMesh[]> {
  const data = kvObj(res.kv('DATA')) ?? {};
  const lodMasks = kvNums(data.m_refLODGroupMasks);
  // the default body group (mesh group mask) and LOD 0
  const groupMasks = kvNums(data.m_refMeshGroupMasks), defMask = data.m_nDefaultMeshGroupMask === undefined ? Infinity : kvNum(data.m_nDefaultMeshGroupMask);
  const inLod0 = (i: number) => (lodMasks.length <= i || (lodMasks[i]! & 1) !== 0) && (groupMasks.length <= i || maskAnd(groupMasks[i]!, defMask));
  const table = kvNums(data.m_remappingTable), starts = kvNums(data.m_remappingTableStarts);
  const remapOf = (i: number) => (starts.length > i ? table.slice(starts[i]!, starts[i + 1] ?? table.length) : undefined);
  const out: DrawMesh[] = [];
  const ctrl = kvObj(res.kv('CTRL'));
  for (const em of kvArr(ctrl?.embedded_meshes)) {
    const e = kvObj(em)!;
    // newer CTRL: m_nMeshIndex / m_nDataBlock / m_nVBIBBlock; older: mesh_index / data_block / vbib_block
    const mi = kvNum(e.m_nMeshIndex ?? e.mesh_index);
    if (!inLod0(mi)) continue;
    const md = kvObj(res.kvAt(kvNum(e.m_nDataBlock ?? e.data_block, -1)));
    if (!md) continue;
    // buffers described in the CTRL entry itself, or in a separate block (MBUF / VBIB: KV3 or binary)
    const vi = kvNum(e.m_nVBIBBlock ?? e.vbib_block, -1);
    const vbib = vi >= 0 ? kvObj(res.kvAt(vi)) ?? readBinaryVbib(res, vi) ?? e : e;
    for (const m of meshesFromRender(res, md, vbib, kvStr(e.m_Name ?? e.name) || label, remapOf(mi))) if (m) out.push(m);
  }
  if (!out.length) {
    const refs = kvArr(data.m_refMeshes);
    for (let i = 0; i < refs.length; i++) {
      if (!inLod0(i)) continue;
      const path = kvStr(refs[i]);
      if (!path) continue;
      const u8 = await readPath(path.replace(/\.vmesh$/, '') + '.vmesh_c');
      if (!u8) continue;
      const mr = readResource(u8);
      const md = kvObj(mr.kv('DATA'));
      const bi = mr.blocks.findIndex((b) => b.type === 'MBUF' || b.type === 'VBIB');
      const vb = bi < 0 ? null : kvObj(mr.kvAt(bi)) ?? readBinaryVbib(mr, bi);
      if (md && vb) for (const m of meshesFromRender(mr, md, vb, label, remapOf(i))) if (m) out.push(m);
    }
  }
  return out;
}

