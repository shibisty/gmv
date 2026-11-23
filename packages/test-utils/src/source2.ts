// Synthetic Source 2 files: binary KV3 v5 (uncompressed), compiled resources with blocks, meshopt-encoded buffers,
// models with embedded meshes, materials, RGBA textures, a world with one node.
import { Bin } from './bin';

/** A float32 array in KV3 (packed typed array); plain JS numbers: integers → INT32, others → DOUBLE. */
export type KVIn = null | boolean | number | string | Float32Array | Uint8Array | KVIn[] | { [k: string]: KVIn };

/** Binary KV3 version 5, no compression, no binary blobs. */
export function kv3(root: KVIn): Uint8Array {
  const strings: string[] = [], sIndex = new Map<string, number>();
  const str = (s: string) => { let i = sIndex.get(s); if (i === undefined) { i = strings.length; strings.push(s); sIndex.set(s, i); } return i; };
  const types: number[] = [], b1: number[] = [], b4 = new Bin(), b8 = new Bin(), objLens: number[] = [];
  let n4 = 0, n8 = 0;
  const put4i = (v: number) => { b4.i32(v); n4++; }, put4f = (v: number) => { b4.f32(v); n4++; };
  const value = (v: KVIn) => {
    if (v === null) types.push(1);
    else if (v === true) types.push(13);
    else if (v === false) types.push(14);
    else if (typeof v === 'number') {
      if (Number.isInteger(v) && Math.abs(v) < 2 ** 31) { types.push(11); put4i(v); }
      else { types.push(5); b8.f64(v); n8++; }
    } else if (typeof v === 'string') { types.push(6); put4i(str(v)); }
    else if (v instanceof Uint8Array) { types.push(10); put4i(v.length); types.push(23); b1.push(...v); }
    else if (v instanceof Float32Array) { types.push(10); put4i(v.length); types.push(19); for (const x of v) put4f(x); }
    else if (Array.isArray(v)) { types.push(8); put4i(v.length); for (const x of v) value(x); }
    else {
      const keys = Object.keys(v);
      types.push(9); objLens.push(keys.length);
      // a member: its type goes to the type stream (inside value()), the key id to the 4-byte lane before the value's lanes
      for (const k of keys) { put4i(str(k)); value(v[k]!); }
    }
  };
  value(root);
  // buffer 1: strings (1-byte lane) + string count (4-byte lane)
  const sb = new Bin();
  for (const s of strings) sb.cstr(s);
  const buf1 = new Bin();
  buf1.bytes(sb.toU8()).align(4).i32(strings.length);
  const c1 = sb.pos;
  // buffer 2: object lengths, 4-byte lane, 8-byte lane, types, trailer
  const buf2 = new Bin();
  for (const n of objLens) buf2.i32(n);
  buf2.bytes(b1);
  buf2.align(4);
  buf2.bytes(b4.toU8());
  if (n8) { buf2.align(8); buf2.bytes(b8.toU8()); }
  buf2.bytes(types);
  buf2.u32(0xffeedd00);
  const u1 = buf1.toU8(), u2 = buf2.toU8();
  const h = new Bin();
  h.u32(0x4b563305).zeros(16).u32(0).u16(0).u16(0)
    .i32(c1).i32(1).i32(0).i32(types.length).u16(0).u16(0)
    .i32(u1.length + u2.length).i32(u1.length + u2.length).i32(0).i32(0)
    .i32(0).i32(0)
    .i32(u1.length).i32(0).i32(u2.length).i32(0) // uncompressed: the game leaves the compressed sizes at 0
    .i32(b1.length).i32(0).i32(n4).i32(n8).i32(0).i32(objLens.length).i32(0).i32(0);
  h.bytes(u1).bytes(u2);
  return h.toU8();
}

/** A compiled resource: header (version 12) + block table + block data; `refs` become a RERL block. */
export function resource(blocks: Array<[string, Uint8Array]>, refs: string[] = []): Uint8Array {
  const all: Array<[string, Uint8Array]> = refs.length ? [['RERL', rerl(refs)], ...blocks] : blocks;
  const b = new Bin();
  b.u32(0).u16(12).u16(0).u32(8).u32(all.length);
  const table = b.pos;
  b.zeros(all.length * 12);
  all.forEach(([type, data], i) => {
    b.align(16);
    const at = b.pos;
    b.bytes(data);
    const e = table + i * 12;
    for (let k = 0; k < 4; k++) b.patchU8(e + k, type.charCodeAt(k));
    b.patchU32(e + 4, at - (e + 4)).patchU32(e + 8, data.length);
  });
  b.patchU32(0, b.pos);
  return b.toU8();
}

function rerl(refs: string[]): Uint8Array {
  const b = new Bin();
  b.u32(8).u32(refs.length);
  const names: number[] = [];
  for (let i = 0; i < refs.length; i++) { b.u64(BigInt(i + 1)); names.push(b.pos); b.u32(0).u32(0); }
  refs.forEach((r, i) => { b.patchU32(names[i]!, b.pos - names[i]!); b.cstr(r); });
  return b.toU8();
}

/** meshopt vertex codec v0, every byte group stored as 8-bit deltas. */
export function meshoptVertices(data: Uint8Array, count: number, size: number): Uint8Array {
  const b = new Bin();
  b.u8(0xa0);
  const blockSize = Math.min((8192 / size) & ~15, 256);
  const last = new Uint8Array(size);
  for (let v0 = 0; v0 < count; v0 += blockSize) {
    const n = Math.min(blockSize, count - v0), nA = (n + 15) & ~15, groups = nA / 16;
    for (let k = 0; k < size; k++) {
      for (let g = 0; g < Math.ceil(groups / 4); g++) b.u8(0xff); // all groups: bits index 3 → 8 bits
      let prev = last[k]!;
      const bytes = new Uint8Array(nA);
      for (let i = 0; i < n; i++) {
        const cur = data[(v0 + i) * size + k]!, d = (cur - prev) & 0xff;
        bytes[i] = ((d << 1) ^ ((d << 24) >> 31)) & 0xff; // zigzag of a signed byte
        prev = cur;
      }
      b.bytes(bytes);
    }
    for (let k = 0; k < size; k++) last[k] = data[(v0 + n - 1) * size + k]!;
  }
  const tail = new Uint8Array(Math.max(32, size));
  b.bytes(tail);
  return b.toU8();
}

/** meshopt index codec v1: every triangle as three explicit (delta-coded) indices. */
export function meshoptIndices(idx: ArrayLike<number>): Uint8Array {
  const b = new Bin(), data = new Bin();
  b.u8(0xe1);
  let last = 0;
  const vbyte = (v: number) => { do { let g = v & 127; v >>>= 7; if (v) g |= 128; data.u8(g); } while (v); };
  for (let t = 0; t < idx.length / 3; t++) {
    b.u8(0xff);
    data.u8(0xff);
    for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]!, d = v - last; vbyte(((d << 1) ^ (d >> 31)) >>> 0); last = v; }
  }
  b.bytes(data.toU8()).zeros(16);
  return b.toU8();
}

export interface S2Vertex { pos: [number, number, number]; uv: [number, number]; /** Lightmap coordinates (a texcoord without shader semantic). */ lm?: [number, number]; /** Bone (mesh-local index, one weight). */ bone?: number }

export interface S2Bone { name: string; parent: number; pos: [number, number, number]; /** x y z w */ rot: [number, number, number, number] }
export interface S2ModelOptions { bones?: S2Bone[]; /** mesh-local bone index → model bone */ remap?: number[]; refs?: string[]; /** Older layout: buffers in a binary MBUF block, snake_case CTRL keys, data stored as is. */ binaryBuffers?: boolean }

/** A model with one embedded mesh: one vertex buffer (POSITION f32×3, TEXCOORD f32×2), one draw call per material. */
export function makeVmdl(name: string, verts: S2Vertex[], draws: Array<{ material: string; indices: number[] }>, opts: S2ModelOptions = {}): Uint8Array {
  const withLm = verts.some((v) => v.lm), withBone = verts.some((v) => v.bone !== undefined);
  const stride = 20 + (withLm ? 8 : 0) + (withBone ? 4 : 0), vb = new Bin();
  for (const v of verts) { vb.f32s(...v.pos, ...v.uv); if (withLm) vb.f32s(...(v.lm ?? [0, 0])); if (withBone) vb.u8(v.bone ?? 0).u8(0).u8(0).u8(0); }
  const allIdx = draws.flatMap((d) => d.indices);
  const layout: KVIn[] = [
    { m_pSemanticName: 'POSITION', m_nSemanticIndex: 0, m_Format: 6, m_nOffset: 0, m_nSlot: 0 },
    { m_pSemanticName: 'TEXCOORD', m_nSemanticIndex: 0, m_Format: 16, m_nOffset: 12, m_nSlot: 0, m_szShaderSemantic: 'LowPrecisionUv' },
    ...(withLm ? [{ m_pSemanticName: 'texcoord', m_nSemanticIndex: 3, m_Format: 16, m_nOffset: 20, m_nSlot: 0, m_szShaderSemantic: '' }] : []),
    ...(withBone ? [{ m_pSemanticName: 'BLENDINDICES', m_nSemanticIndex: 0, m_Format: 30, m_nOffset: withLm ? 28 : 20, m_nSlot: 0, m_szShaderSemantic: '' }] : []),
  ];
  const ctrl = kv3({ embedded_meshes: [{
    m_Name: 'meshset_0', m_nMeshIndex: 0, m_nDataBlock: 4, // RERL comes first: 0 RERL, 1 CTRL, 2 MVTX, 3 MIDX, 4 MDAT
    m_vertexBuffers: [{ m_nBlockIndex: 2, m_nElementCount: verts.length, m_nElementSizeInBytes: stride, m_bMeshoptCompressed: 1, m_inputLayoutFields: layout }],
    m_indexBuffers: [{ m_nBlockIndex: 3, m_nElementCount: allIdx.length, m_nElementSizeInBytes: 2, m_bMeshoptCompressed: 1, m_inputLayoutFields: [] }],
  }] });
  let start = 0;
  const mdat = kv3({ _class: 'CRenderMesh', m_sceneObjects: [{ m_drawCalls: draws.map((d) => {
    const dc = { m_nPrimitiveType: 'RENDER_PRIM_TRIANGLES', m_nBaseVertex: 0, m_nVertexCount: verts.length, m_nStartIndex: start, m_nIndexCount: d.indices.length,
      m_indexBuffer: { m_hBuffer: 0, m_nBindOffsetBytes: 0 }, m_vertexBuffers: [{ m_hBuffer: 0, m_nBindOffsetBytes: 0 }], m_material: d.material };
    start += d.indices.length;
    return dc;
  }) }] });
  const bones = opts.bones ?? [];
  const data = kv3({
    m_name: name, m_refMeshes: [], m_refLODGroupMasks: [255],
    m_modelSkeleton: {
      m_boneName: bones.map((b) => b.name), m_nParent: bones.map((b) => b.parent),
      m_bonePosParent: bones.map((b) => new Float32Array(b.pos)), m_boneRotParent: bones.map((b) => new Float32Array(b.rot)),
    },
    m_remappingTable: opts.remap ?? bones.map((_, i) => i), m_remappingTableStarts: [0],
  });
  if (opts.binaryBuffers) {
    const ib = new Bin();
    for (const i of allIdx) ib.u16(i);
    return resource([
      ['MDAT', mdat],
      ['MBUF', binaryVbib([{ count: verts.length, stride, fields: layout as Array<Record<string, KVIn>>, data: vb.toU8() }], [{ count: allIdx.length, stride: 2, data: ib.toU8() }])],
      ['CTRL', kv3({ embedded_meshes: [{ name: 'meshset_0', mesh_index: 0, data_block: 1, vbib_block: 2, morph_block: -1 }] })],
      ['DATA', data],
    ], [...draws.map((d) => d.material), ...(opts.refs ?? [])]);
  }
  return resource([
    ['CTRL', ctrl],
    ['MVTX', meshoptVertices(vb.toU8(), verts.length, stride)],
    ['MIDX', meshoptIndices(allIdx)],
    ['MDAT', mdat],
    ['DATA', data],
  ], [...draws.map((d) => d.material), ...(opts.refs ?? [])]);
}

/** A material with a color texture and optional int params (F_ALPHA_TEST…). */
export function makeVmat(name: string, color: string, shader = 'csgo_complex.vfx', ints: Record<string, number> = {}): Uint8Array {
  return resource([['DATA', kv3({
    m_materialName: name, m_shaderName: shader,
    m_intParams: Object.entries(ints).map(([k, v]) => ({ m_name: k, m_nValue: v })),
    m_textureParams: color ? [{ m_name: 'g_tColor', m_pValue: color }] : [],
  })]], color ? [color] : []);
}

/** A texture with one mip: header + raw mip data (format: 4 RGBA8888, 19 BC6H, 20 BC7…; flags 16 = cube). */
export function makeVtexRaw(w: number, h: number, format: number, data: Uint8Array, flags = 0): Uint8Array {
  const d = new Bin();
  d.u16(1).u16(flags).f32s(0, 0, 0, 0).u16(w).u16(h).u16(1).u8(format).u8(1).u32(0).u32(8).u32(0);
  const res = resource([['DATA', d.toU8()]]);
  const out = new Uint8Array(res.length + data.length);
  out.set(res); out.set(data, res.length);
  return out;
}

/** An RGBA8888 texture with one mip, filled with one color. */
export function makeVtex(w: number, h: number, rgba: [number, number, number, number]): Uint8Array {
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set(rgba, i * 4);
  return makeVtexRaw(w, h, 4, px);
}

/** A BC6H block in mode 11 (one region, 10-bit endpoints, not transformed): endpoints e0/e1 (RGB 0..1023), 4-bit indices. */
export function bc6hBlock(e0: [number, number, number], e1: [number, number, number], indices: number[]): Uint8Array {
  const bits: number[] = [];
  const put = (v: number, n: number) => { for (let i = 0; i < n; i++) bits.push((v >> i) & 1); };
  put(0b00011, 5);
  for (const c of e0) put(c, 10);
  for (const c of e1) put(c, 10);
  indices.forEach((ix, i) => put(ix, i === 0 ? 3 : 4));
  const out = new Uint8Array(16);
  bits.forEach((b, i) => { out[i >> 3] = out[i >> 3]! | (b << (i & 7)); });
  return out;
}

/** A world with lightmaps: uv scale and the lightmap paths (irradiance, direct_light_shadows). */
export function makeLitWorld(nodePrefix: string, entities: string, lightmaps: string[], uvScale: [number, number] = [1, 1]): Uint8Array {
  return resource([['DATA', kv3({
    m_worldNodes: [{ m_worldNodePrefix: nodePrefix }], m_entityLumps: [entities],
    m_worldLightingInfo: { m_bHasLightmaps: true, m_vLightmapUvScale: new Float32Array(uvScale), m_lightMaps: lightmaps },
  })]]);
}

/** A world (vwrld) with one node and an entity lump. */
export function makeWorld(nodePrefix: string, entities?: string): Uint8Array {
  return resource([['DATA', kv3({ m_worldNodes: [{ m_worldNodePrefix: nodePrefix }], m_entityLumps: entities ? [entities] : [] })]]);
}

/** A world node: plain scene objects (model + 3×4 transform) and aggregates (draw call fragments with transforms). */
export function makeNode(objects: Array<{ model: string; transform: number[] }>, aggregates: Array<{ model: string; fragments: Array<{ draw: number; transform?: number[] }> }> = []): Uint8Array {
  return resource([['DATA', kv3({
    m_sceneObjects: objects.map((o) => ({ m_renderableModel: o.model, m_vTransform: [o.transform.slice(0, 4), o.transform.slice(4, 8), o.transform.slice(8, 12)].map((r) => new Float32Array(r)) })),
    m_aggregateSceneObjects: aggregates.map((a) => ({
      m_renderableModel: a.model,
      m_aggregateMeshes: a.fragments.map((f) => ({ m_nDrawCallIndex: f.draw, m_bHasTransform: !!f.transform, m_nLODGroupMask: 0, m_nLODSetupIndex: -1 })),
      m_fragmentTransforms: a.fragments.filter((f) => f.transform).map((f) => new Float32Array(f.transform!)),
    })),
  })]]);
}

/** An entity lump: entities as key/value objects (classname, model, origin, angles…). */
export function makeEntities(ents: Array<Record<string, KVIn>>): Uint8Array {
  return resource([['DATA', kv3({ m_name: 'default_ents', m_entityKeyValues: ents.map((v) => ({ m_connections: [], keyValues3Data: { version: 1, values: v } })) })]]);
}

/** An AnimGraph 2 skeleton (vnmskel_c): bone names and parents. */
export function makeNmSkel(names: string[], parents: number[]): Uint8Array {
  return resource([['DATA', kv3({ m_boneIDs: names, m_parentIndices: parents })]]);
}

/** A graph (vnmgraph_c): only its external references (clips, sub-graphs) matter to the viewer. */
export function makeNmGraph(refs: string[]): Uint8Array {
  return resource([['DATA', kv3({ m_nodePaths: [] })]], refs);
}

const QMIN = -1 / Math.SQRT2, QLEN = 2 / Math.SQRT2;
/** 48-bit quaternion (x y z w): the largest component dropped, its index in the top bits of the first two words. */
export function nmQuat(q: [number, number, number, number]): number[] {
  let L = 0;
  for (let i = 1; i < 4; i++) if (Math.abs(q[i]!) > Math.abs(q[L]!)) L = i;
  const s = q[L]! < 0 ? -1 : 1, rest = q.filter((_, i) => i !== L).map((c) => Math.round(((c * s - QMIN) / QLEN) * 0x7fff));
  return [rest[0]! | ((L >> 1) << 15), rest[1]! | ((L & 1) << 15), rest[2]!];
}

export interface NmTrack { rot?: Array<[number, number, number, number]>; constRot?: [number, number, number, number]; pos?: [number, number, number] }
/** A clip (vnmclip_c): per bone either animated rotations (one per frame) or a constant rotation; static translations. */
export function makeNmClip(skeleton: string, frames: number, duration: number, tracks: NmTrack[]): Uint8Array {
  const words: number[] = [], offsets: number[] = [];
  for (let f = 0; f < frames; f++) {
    offsets.push(words.length);
    for (const t of tracks) if (t.rot) words.push(...nmQuat(t.rot[f]!));
  }
  const data = new Uint8Array(words.length * 2);
  words.forEach((w, i) => { data[i * 2] = w & 255; data[i * 2 + 1] = w >> 8; });
  const range = (start: number) => ({ m_flRangeStart: start, m_flRangeLength: 1 });
  const kv = kv3({
    m_skeleton: skeleton, m_nNumFrames: frames, m_flDuration: duration,
    m_trackCompressionSettings: tracks.map((t) => ({
      m_translationRangeX: range(t.pos?.[0] ?? 0), m_translationRangeY: range(t.pos?.[1] ?? 0), m_translationRangeZ: range(t.pos?.[2] ?? 0), m_scaleRange: range(1),
      m_constantRotation: new Float32Array(t.constRot ?? [0, 0, 0, 1]), m_bIsRotationStatic: !t.rot, m_bIsTranslationStatic: true, m_bIsScaleStatic: true,
    })),
    m_compressedPoseOffsets: offsets, m_compressedPoseData: data, m_bIsAdditive: false,
  });
  return resource([['DATA', kv]], [skeleton]);
}

/** Binary VBIB / MBUF block: 24-byte buffer headers (self-relative offsets), 56-byte attributes, uncompressed data (bit 26 set). */
function binaryVbib(vbs: Array<{ count: number; stride: number; fields: Array<Record<string, KVIn>>; data: Uint8Array }>, ibs: Array<{ count: number; stride: number; data: Uint8Array }>): Uint8Array {
  const b = new Bin();
  b.u32(0).u32(vbs.length).u32(0).u32(ibs.length);
  const vAt = b.pos; b.zeros(vbs.length * 24);
  const iAt = b.pos; b.zeros(ibs.length * 24);
  b.patchU32(0, vAt).patchU32(8, iAt - 8);
  const all = [...vbs.map((v) => ({ ...v, at: 0 })), ...ibs.map((v) => ({ ...v, fields: [] as Array<Record<string, KVIn>>, at: 0 }))];
  all.forEach((x, k) => {
    const e = k < vbs.length ? vAt + k * 24 : iAt + (k - vbs.length) * 24;
    b.patchU32(e, x.count).patchU32(e + 4, x.stride | 0x4000000);
    b.align(4);
    b.patchU32(e + 8, b.pos - (e + 8)).patchU32(e + 12, x.fields.length);
    for (const f of x.fields) { const st = b.pos; b.fixed(String(f.m_pSemanticName), 32).i32(Number(f.m_nSemanticIndex)).u32(Number(f.m_Format)).u32(Number(f.m_nOffset)).i32(0).u32(0).i32(0); void st; }
    b.align(4);
    b.patchU32(e + 16, b.pos - (e + 16)).patchU32(e + 20, x.data.length);
    b.bytes(x.data);
  });
  return b.toU8();
}
