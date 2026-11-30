// Dunia models (Far Cry 2): .xbg (geometry) and .xbm (material) share the "HSEM" (MESH) container:
//   u32 "MESH", u16 version 0x2a, u16, u32 hash, …, u32 [0x1c] root chunk count; a chunk is u32 tag (bytes reversed),
//   u32 1, u32 full size, u32 own data size, u32 child count; children come before their data.
// .xbg chunks:
//   RMTL = materials: u32 n, u32 0, n × (u32 length, .xbm path, 0);
//   NODE = nodes: u32 n, u32 0, n × (i32 first child, i32 next, i32 parent, quaternion xyzw, position, scale,
//          i32, f32, f32, u32 length, name, 0, u32 hash);
//   SKID = parts: u32 n, n × (u32 hash, u16 LOD, u16 node);  SKND = parts: u32 n, n × (f32 distance, sphere f32×4,
//          box f32×6, u32 LOD, u32, u32 length, name "…_LOD0", 0), a child CLUS per part: u32 k, k × cluster
//          (u16 material, u16 triangles ×2, u16 indices, u16 stride, u16 vertices, u16 format, u16×48 = nodes for vertex bones);
//   LODS = geometry: u32 LOD count, per LOD: f32 distance, u32 buffers, buffers (u32 format, u32 stride, u32 vertices,
//          u32 offset in the LOD vertex data), u32 primitive count, primitives of 7×u32 (buffer, part, cluster in the part,
//          first index, last vertex in the buffer, byte offset of the first vertex, 0), u32 vertex bytes +
//          alignment to 16 (in the file), vertices of all buffers, u32 indices + alignment, u16 indices (from the buffer start);
//   PCMP / UCMP = position / UV decompression: f32 offset, f32 multiplier (value = s16 · multiplier + offset).
// 16-byte vertex (0x008a, grass): position, UV, color; normals are computed from triangles.
// 32-byte vertex (format 0x0bca): position s16×3 + s16 (1), UV s16×2, UV2 s16×2, normal u8×4 (BGRA), color u8×4,
//   tangent, binormal. 40 bytes (0x0bda, skinned): position, UV, UV2, weights u8×4, bones u8×4 (cluster table index),
//   normal, color, tangent, binormal. Triangles are clockwise (D3D): the order is swapped on read.
// .xbm material: the same container, DMTL chunk: 5 bytes, u32+name, u32+shader, u32 n, n × (u32+.xbt path, u32+slot), numbers.
//   Color slots by shader: Generic/Weapon/Vehicle/Hair/Leaf use DiffuseTexture1, Skin uses SkinTexture, Cloth uses FabricTexture.
// Coordinate system: Z up, metres.
import { boundsOf, computeNormals, skinnedBounds } from '@gmvjs/core/geometry';
import { compose, mulCol, rigidInv } from '@gmvjs/core/math';
import type { LoadContext } from '@gmvjs/core/plugin';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Archive, ArchiveEntry, Mesh, Model, NodeMotion, VFile } from '@gmvjs/core/types';
import { buildMabMotion, matQuat, parseMab, parseSkeleton, type DuniaSkelBone } from './mab';

interface Chunk { tag: string; at: number; size: number; data: number; dsize: number; kids: Chunk[] }

export function readChunks(u: Uint8Array): Chunk[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 0x20 || dv.getUint32(0, true) !== 0x4d455348) throw new Error('Не модель Dunia (нет «MESH»)');
  const walk = (p: number, end: number, depth: number): Chunk[] => {
    const out: Chunk[] = [];
    while (p + 20 <= end) {
      const tag = String.fromCharCode(u[p + 3]!, u[p + 2]!, u[p + 1]!, u[p]!), size = dv.getUint32(p + 8, true), dsize = dv.getUint32(p + 12, true), nk = dv.getUint32(p + 16, true);
      if (size < 20 || p + size > end || dsize > size - 20 || depth > 8) throw new Error(`XBG: чанк ${tag} повреждён`);
      const data = p + size - dsize;
      out.push({ tag, at: p, size, data, dsize, kids: nk ? walk(p + 20, data, depth + 1) : [] });
      p += size;
    }
    return out;
  };
  return walk(0x20, u.length, 0);
}

class R {
  readonly dv: DataView;
  constructor(readonly u: Uint8Array, public p: number) { this.dv = new DataView(u.buffer, u.byteOffset, u.byteLength); }
  u8() { return this.u[this.p++]!; }
  u16() { const v = this.dv.getUint16(this.p, true); this.p += 2; return v; }
  u32() { const v = this.dv.getUint32(this.p, true); this.p += 4; return v; }
  i32() { const v = this.dv.getInt32(this.p, true); this.p += 4; return v; }
  f32() { const v = this.dv.getFloat32(this.p, true); this.p += 4; return v; }
  str() {
    const n = this.u32();
    if (n > 4096 || this.p + n > this.u.length) throw new Error(`Dunia: строка длиной ${n} на ${this.p - 4}`);
    let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.u[this.p + i]!); this.p += n + 1; return s;
  }
  align16() { this.p = (this.p + 15) & ~15; }
}

export interface XbgNode { name: string; parent: number; rot: number[]; pos: number[]; scale: number[] }
export interface XbgCluster { mat: number; tris: number; palette: number[] }
export interface XbgPrim { buffer: number; part: number; cluster: number; firstIndex: number; lastVertex: number; firstVertex: number }
/** LOD vertex buffer: format, stride, vertex count, offset in the LOD's shared vertex data. */
export interface XbgBuffer { format: number; stride: number; vcount: number; base: number }
export interface XbgLod { dist: number; buffers: XbgBuffer[]; prims: XbgPrim[]; vAt: number; iAt: number; icount: number }
export interface Xbg {
  materials: string[]; nodes: XbgNode[]; parts: Array<{ name: string; lod: number; node: number }>; clusters: XbgCluster[][];
  lods: XbgLod[]; pcmp: [number, number]; ucmp: [number, number]; u: Uint8Array;
  /** Animation bones (O2BM): inverse bind matrices (column-major) in bone order. */
  o2bm: Float64Array[];
}

export function parseXbg(u: Uint8Array): Xbg {
  const chunks = readChunks(u);
  const find = (t: string, list = chunks): Chunk | undefined => { for (const c of list) { if (c.tag === t) return c; const k = find(t, c.kids); if (k) return k; } return undefined; };
  const x: Xbg = { materials: [], nodes: [], parts: [], clusters: [], lods: [], pcmp: [0, 1 / 32768], ucmp: [0, 1 / 32768], u, o2bm: [] };
  const rm = find('RMTL');
  if (rm) { const r = new R(u, rm.data), n = r.u32(); r.u32(); for (let i = 0; i < n; i++) x.materials.push(r.str()); }
  const nd = find('NODE');
  if (nd) {
    const r = new R(u, nd.data), n = r.u32(); r.u32();
    for (let i = 0; i < n; i++) {
      r.i32(); r.i32(); const parent = r.i32();
      const q = [r.f32(), r.f32(), r.f32(), r.f32()], pos = [r.f32(), r.f32(), r.f32()], scale = [r.f32(), r.f32(), r.f32()];
      r.i32(); r.f32(); r.f32();
      const name = r.str(); r.u32();
      x.nodes.push({ name, parent, rot: [q[3]!, q[0]!, q[1]!, q[2]!], pos, scale });
    }
  }
  const sk = find('SKND'), sid = find('SKID');
  const partNode: number[] = [];
  if (sid) { const r = new R(u, sid.data), n = r.u32(); for (let i = 0; i < n; i++) { r.u32(); r.u16(); const nd2 = r.u16(); partNode.push(nd2 === 0xffff ? -1 : nd2); } }
  if (sk) {
    const r = new R(u, sk.data), n = r.u32();
    for (let i = 0; i < n; i++) { r.p += 44; const lod = r.u32(); r.u32(); x.parts.push({ name: r.str(), lod, node: partNode[i] ?? -1 }); }
    const cl = sk.kids.find((k) => k.tag === 'CLUS');
    if (cl) {
      const r2 = new R(u, cl.data);
      for (let i = 0; i < n && r2.p < cl.data + cl.dsize; i++) {
        const k = r2.u32(), list: XbgCluster[] = [];
        for (let j = 0; j < k; j++) {
          const mat = r2.u16(), tris = r2.u16(); r2.p += 10;
          const palette: number[] = [];
          for (let b = 0; b < 48; b++) palette.push(r2.u16());
          list.push({ mat, tris, palette });
        }
        x.clusters.push(list);
      }
    }
  }
  const ld = find('LODS');
  if (!ld) throw new Error('XBG: нет геометрии (LODS)');
  {
    const r = new R(u, ld.data), n = r.u32();
    for (let l = 0; l < n; l++) {
      const dist = r.f32(), nb = r.u32(), buffers: XbgBuffer[] = [];
      for (let b = 0; b < nb; b++) buffers.push({ format: r.u32(), stride: r.u32(), vcount: r.u32(), base: r.u32() });
      const np = r.u32(), prims: XbgPrim[] = [];
      for (let i = 0; i < np; i++) {
        const buffer = r.u32(), part = r.u32(), cluster = r.u32(), firstIndex = r.u32(), lastVertex = r.u32(), voff = r.u32(); r.u32();
        const bf = buffers[buffer];
        if (!bf) throw new Error('XBG: примитив ссылается на несуществующий буфер');
        prims.push({ buffer, part, cluster, firstIndex, lastVertex, firstVertex: (voff - bf.base) / bf.stride });
      }
      const vb = r.u32(); r.align16(); const vAt = r.p; r.p += vb;
      const ic = r.u32(); r.align16(); const iAt = r.p; r.p += ic * 2;
      if (r.p > ld.data + ld.dsize || vb !== buffers.reduce((s2, b) => s2 + b.vcount * b.stride, 0)) throw new Error('XBG: буфер LOD повреждён');
      x.lods.push({ dist, buffers, prims, vAt, iAt, icount: ic });
    }
  }
  const ob = find('O2BM');
  if (ob && ob.dsize >= 4) {
    const dv2 = new DataView(u.buffer, u.byteOffset, u.byteLength), n = dv2.getUint32(ob.data, true);
    if (4 + n * 64 <= ob.dsize) for (let i = 0; i < n; i++) x.o2bm.push(Float64Array.from({ length: 16 }, (_, k) => dv2.getFloat32(ob.data + 4 + i * 64 + k * 4, true)));
  }
  const cmp = (t: string): [number, number] | null => { const c = find(t); if (!c || c.dsize < 8) return null; const dv = new DataView(u.buffer, u.byteOffset + c.data, 8); return [dv.getFloat32(0, true), dv.getFloat32(4, true)]; };
  x.pcmp = cmp('PCMP') ?? x.pcmp;
  x.ucmp = cmp('UCMP') ?? x.ucmp;
  return x;
}

export interface XbmMaterial { name: string; shader: string; textures: Record<string, string> }

export function parseXbm(u: Uint8Array): XbmMaterial {
  const c = readChunks(u).find((k) => k.tag === 'DMTL');
  if (!c) throw new Error('XBM: нет чанка DMTL');
  const r = new R(u, c.data + 5);
  const name = r.str(), shader = r.str(), n = r.u32(), textures: Record<string, string> = {};
  for (let i = 0; i < n && i < 64; i++) { const path = r.str(), slot = r.str(); if (path) textures[slot] = path; }
  return { name, shader, textures };
}

/**
 * Character "kits" (merc_kit, multiplayer classes, female_civilian_kit): all swappable parts live in one model.
 * By default one part per slot is visible (a head with its eyes, a body of its race, hair, top, bottom, shoes; "no hat",
 * "no glasses", "no gear" where available), "DUMMY…" are hidden. Returns the names of the parts to hide.
 */
export function kitHiddenParts(names: readonly string[]): Set<string> {
  const parts = [...new Set(names)], hidden = new Set<string>();
  const heads = parts.filter((n) => /HEAD/.test(n) && !/EYES|ROOT/.test(n));
  if (heads.length < 2 && !parts.some((n) => /DUMMY/.test(n))) return hidden; // not a kit
  const key = (n: string) => n.replace(/^P_[A-Z]+_/, '').replace(/_LOD\d+$/, '').replace(/_/g, '');
  const head = heads.find((n) => /CAUCASIANHEAD01/.test(n)) ?? heads[0];
  const race = head && /NUBIAN/.test(head) ? 'NUBIAN' : 'CAUCASIAN';
  const choose = (list: string[], prefer: RegExp[] = []) => {
    if (list.length < 2) return;
    let keep = list[0]!;
    for (const re of prefer) { const f = list.find((n) => re.test(n)); if (f) { keep = f; break; } }
    for (const n of list) if (n !== keep) hidden.add(n);
  };
  for (const n of parts) if (/DUMMY/.test(n)) hidden.add(n);
  for (const n of heads) if (n !== head) hidden.add(n);
  if (head) for (const n of parts.filter((x) => /EYES/.test(x))) if (key(n).replace(/^EYES/, '') !== key(head)) hidden.add(n);
  const rest = parts.filter((n) => !hidden.has(n) && !heads.includes(n) && !/EYES/.test(n));
  const slot = (re: RegExp, not?: RegExp) => rest.filter((n) => re.test(n) && !(not && not.test(n)));
  const top = slot(/_UB_|DRESS/); // TOP_BODY is the body with arms, not clothing
  choose(top);
  const topKept = top.find((n) => !hidden.has(n)) ?? '';
  const armsStyle = /BEATER/.test(topKept) ? 'BEATER' : /VEST/.test(topKept) ? 'LONGVEST' : 'SHIRT';
  // body of its own race; arms under the top
  for (const re of [/_ARMS$/, /BCHEST/, /_LEGS$/]) {
    const list = slot(re);
    choose(list, re.source === '_ARMS$' ? [new RegExp(`${race}_${armsStyle}_ARMS`), new RegExp(race)] : [new RegExp(race)]);
  }
  choose(slot(/HAIR/), [race === 'NUBIAN' ? /AFRO/ : /CAUC/]);
  choose(slot(/HAT|CAP\d|BEANIE|BANDANA/), [/NOHAT/]);
  choose(slot(/GLASS|GOGGLE/), [/NOGLASS/]);
  choose(slot(/_LB_.*(PANT|JEANS|SKIRT)|LEGS_.*SKIRT/));
  choose(slot(/BOOT/));
  choose(slot(/GEAR|BACKPACK|STRAPS|LEATHER_VEST|TACTICAL_VEST|FLACK_JACKET|VESTSPORT/), [/NOGEAR/]);
  for (const j of ['BRACELET', 'NECKLACE']) choose(slot(new RegExp(j)));
  return hidden;
}

/** Vertex layout by stride: normal offset (−1 = none, computed from triangles), weights/bones from 16. */
const LAYOUT: Record<number, { normal: number; skin: boolean }> = { 16: { normal: -1, skin: false }, 32: { normal: 16, skin: false }, 40: { normal: 24, skin: true } };

/** Foliage, grass and hair shaders: alpha cutout. */
const ALPHA_SHADERS = new Set(['Leaf', 'BigLeaf', 'Grass', 'Hair', 'Decal']);

const slotOf = (t: Record<string, string>, ...keys: string[]) => { for (const k of keys) if (t[k]) return t[k]; return undefined; };

/**
 * Animation bones -> nodes. Bone i of the O2BM list is the node whose world pose matches the bone pose up to a common
 * transform T (for animals T = 1; for humans O2BM bones are relative to the pelvis at the origin, rotated 90° about Z).
 * T is found by trying nodes for bone 0. The list lacks "…Nub", the root and parts, so numbers differ from NODE.
 * Returns the nodes (−1 = not found) and T (animation frame -> model world).
 */
export function o2bmNodes(x: Xbg): { nodes: number[]; frame: Float64Array } {
  const N = xbgSkeletonNodes(x.nodes).map((s) => rigidInv(s.offset!));
  const O = x.o2bm.map((m) => rigidInv(m));
  const id: Float64Array = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  if (!O.length) return { nodes: [], frame: id };
  const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[12]! - b[12]!, a[13]! - b[13]!, a[14]! - b[14]!) + Math.hypot(...[0, 1, 2, 4, 5, 6, 8, 9, 10].map((k) => a[k]! - b[k]!));
  const match = (T: ArrayLike<number>, limit: number, hard = false) => {
    const out: number[] = [];
    for (const o of O) {
      const w = mulCol(T, o);
      let bj = -1, bd = 0.02;
      N.forEach((n, j) => { const d = dist(n, w); if (d < bd) { bd = d; bj = j; } });
      out.push(bj);
      if (out.length >= limit && (hard || out.every((v) => v < 0))) break;
    }
    return out;
  };
  // fast path: the frames match
  let best: { n: number; nodes: number[]; frame: Float64Array } = { n: -1, nodes: [], frame: id };
  const direct = match(id, O.length);
  best = { n: direct.filter((j) => j >= 0).length, nodes: direct, frame: id };
  if (best.n < O.length) {
    N.forEach((n, c) => {
      const T = mulCol(n, rigidInv(O[0]!));
      const probe = match(T, 8, true);
      // the right frame matches most of the first bones; a full match only for such candidates (Avatar rigs: 160 nodes)
      if (probe.length < O.length && probe.filter((v) => v >= 0).length < Math.min(4, probe.length)) return;
      const nodes = probe.length === O.length ? probe : match(T, O.length), k = nodes.filter((j) => j >= 0).length;
      if (k > best.n) best = { n: k, nodes, frame: T };
    });
  }
  return { nodes: best.nodes, frame: best.frame };
}

/**
 * Hierarchy as in the animation skeleton: helper bones (knees, elbows) hang from the pelvis in the model but from the
 * thigh/upper arm in .skeleton; without re-parenting they do not follow the limb. The bind pose is preserved. parentOf: parent name by bone name.
 */
export function reparentNodes(sn: SkeletonNode[], parentOf: ReadonlyMap<string, string>): SkeletonNode[] {
  const byName = new Map(sn.map((n, i) => [n.name.toLowerCase(), i]));
  const world: Float64Array[] = [];
  sn.forEach((n, i) => { world[i] = n.parent >= 0 ? mulCol(world[n.parent]!, n.local) : Float64Array.from(n.local); });
  return sn.map((n, i) => {
    const pn = parentOf.get(n.name.toLowerCase());
    const p = pn === undefined ? undefined : byName.get(pn);
    if (p === undefined || p === n.parent || p >= i) return n;
    return { ...n, parent: p, local: mulCol(rigidInv(world[p]!), world[i]!) };
  });
}

/**
 * Skeleton nodes: node poses are in parent space. frame: the vertex frame of skinned meshes; for humans vertices are written
 * in the O2BM bone frame (pelvis at the origin) while nodes are in the model frame; offset = (node world bind pose)⁻¹ · frame.
 */
export function xbgSkeletonNodes(nodes: XbgNode[], frame?: ArrayLike<number>): SkeletonNode[] {
  const local = nodes.map((n) => { const m = new Float64Array(16); compose(n.pos, n.rot, n.scale, m); return m; });
  const world: Float64Array[] = [];
  nodes.forEach((n, i) => { world[i] = n.parent >= 0 && n.parent < i ? mulCol(world[n.parent]!, local[i]!) : local[i]!; });
  return nodes.map((n, i) => ({ name: n.name, parent: n.parent >= 0 && n.parent < i ? n.parent : -1, local: local[i]!, offset: frame ? mulCol(rigidInv(world[i]!), frame) : rigidInv(world[i]!) }));
}

/**
 * The model's animation skeleton: "<model name>_ref.skeleton" next to it, then up the folders "hips_ref.skeleton",
 * "pelvis_ref.skeleton", "_common\\pelvis_ref.skeleton" (Avatar: "<faction>\\original_template\\pelvis_ref.skeleton");
 * for humans outside graphics\\characters (actors), the shared human skeleton.
 */
export function skeletonCandidates(modelPath: string, human = false): string[] {
  const parts = modelPath.replace(/\//g, '\\').toLowerCase().split('\\'), stem = parts[parts.length - 1]!.replace(/\.xbg$/, '');
  const dirs = parts.slice(0, -1), out = [`${dirs.join('\\')}\\${stem}_ref.skeleton`];
  for (let n = dirs.length; n >= 2; n--) {
    const dir = dirs.slice(0, n).join('\\');
    out.push(`${dir}\\hips_ref.skeleton`, `${dir}\\pelvis_ref.skeleton`, `${dir}\\_common\\pelvis_ref.skeleton`);
    // Avatar: graphics\av_characters\<faction>\original_template\pelvis_ref.skeleton next to the _kit parts
    if (dirs[n - 2] === 'av_characters') out.push(`${dir}\\original_template\\pelvis_ref.skeleton`);
    // Na'vi NPCs share the avatar rig
    if (dirs[n - 2] === 'av_characters' && dirs[n - 1] === 'navi') out.push('graphics\\av_characters\\avatar\\original_template\\pelvis_ref.skeleton');
  }
  if (human) out.push('graphics\\characters\\_common\\pelvis_ref.skeleton');
  return out;
}

/** Near-LOD meshes of an .xbg model (with .xbm materials from the archive); matCache is a shared material cache (for levels). */
export async function xbgMeshes(u: Uint8Array, arc: Archive | null, matCache?: Map<string, Promise<XbmMaterial | null>>, lodIndex = 0, parsed?: Xbg) {
  const x = parsed ?? parseXbg(u), lod = x.lods[Math.min(lodIndex, x.lods.length - 1)];
  if (!lod) throw new Error('XBG: нет LOD');
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  for (const b of lod.buffers) if (!LAYOUT[b.stride]) throw new Error(`XBG: вершина ${b.stride} байт (формат ${b.format.toString(16)}) пока не поддерживается`);
  const skinned = lod.buffers.some((b) => LAYOUT[b.stride]!.skin);
  const readMat = async (p: string) => {
    const e = arc?.lookup(p);
    if (!arc || !e) return null;
    try { return parseXbm(await arc.read(e)); } catch { return null; }
  };
  const mats = await Promise.all(x.materials.map((p) => {
    if (!matCache) return readMat(p);
    const k = p.toLowerCase();
    let r = matCache.get(k);
    if (!r) { r = readMat(p); matCache.set(k, r); }
    return r;
  }));
  const [po, ps] = x.pcmp, [uo, us] = x.ucmp;
  const meshes: Mesh[] = [];
  lod.prims.forEach((pr, k) => {
    const next = lod.prims[k + 1], end = next ? next.firstIndex : lod.icount;
    const cl = x.clusters[pr.part]?.[pr.cluster], v0 = pr.firstVertex, nv = pr.lastVertex - v0 + 1;
    const bf = lod.buffers[pr.buffer]!, L = LAYOUT[bf.stride]!;
    if (nv <= 0 || end <= pr.firstIndex) return;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const bone = new Float32Array(nv * 4), weight = new Float32Array(nv * 4);
    for (let i = 0; i < nv; i++) {
      const o = lod.vAt + bf.base + (v0 + i) * bf.stride;
      for (let c = 0; c < 3; c++) pos[i * 3 + c] = dv.getInt16(o + c * 2, true) * ps + po;
      uv[i * 2] = dv.getInt16(o + 8, true) * us + uo; uv[i * 2 + 1] = dv.getInt16(o + 10, true) * us + uo;
      if (L.normal >= 0) { const n = o + L.normal; nor[i * 3] = u[n + 2]! / 127.5 - 1; nor[i * 3 + 1] = u[n + 1]! / 127.5 - 1; nor[i * 3 + 2] = u[n]! / 127.5 - 1; }
      if (L.skin && cl) {
        let sum = 0;
        for (let b = 0; b < 4; b++) { const w = u[o + 16 + b]! / 255; weight[i * 4 + b] = w; sum += w; bone[i * 4 + b] = cl.palette[u[o + 20 + b]!] ?? 0; }
        if (sum > 0) for (let b = 0; b < 4; b++) weight[i * 4 + b]! /= sum; else weight[i * 4] = 1;
      } else weight[i * 4] = 1;
    }
    const cnt = end - pr.firstIndex, indices = nv > 65535 ? new Uint32Array(cnt) : new Uint16Array(cnt);
    for (let t = 0; t + 2 < cnt; t += 3) {
      const a = lod.iAt + (pr.firstIndex + t) * 2;
      indices[t] = dv.getUint16(a, true) - v0; indices[t + 1] = dv.getUint16(a + 4, true) - v0; indices[t + 2] = dv.getUint16(a + 2, true) - v0;
    }
    for (let t = 0; t < cnt; t++) if (indices[t]! >= nv) throw new Error('XBG: индекс вне вершин примитива');
    const normals = L.normal >= 0 ? nor : computeNormals(pos, indices);
    const part = x.parts[pr.part], matPath = cl ? x.materials[cl.mat] : undefined, mat = cl ? mats[cl.mat] : null;
    const partName = (part?.name ?? `part${pr.part}`).replace(/_LOD\d+$/i, '');
    const tex = mat ? slotOf(mat.textures, 'DiffuseTexture1', 'SkinTexture', 'FabricTexture', 'DiffuseTexture', 'DiffuseTexture2') : undefined;
    const mesh: Mesh = {
      name: `${partName} · ${mat?.name ?? matPath?.split('\\').pop() ?? '?'}`,
      texture: tex ?? '', material: matPath, vertexCount: nv, pos, nor: normals, uv, bone, weight, indices, skinned: L.skin && !!cl,
    };
    if (mat) {
      const nm = slotOf(mat.textures, 'NormalTexture1', 'NormalTexture'), sp = slotOf(mat.textures, 'SpecularTexture1', 'SpecularTexture');
      if (nm) mesh.normalMap = nm;
      if (sp) mesh.surface = { specular: { map: sp, channel: 0 }, source: 'Far Cry 2 .xbm' };
      mesh.shader = mat.shader;
      if (ALPHA_SHADERS.has(mat.shader)) mesh.alphaTest = true;
    }
    // by default the whole car by day: damage states (…STATE02), night headlights (…_N_…) and light cones are hidden
    if (/STATE0*[2-9]$/i.test(partName) || /_N_/i.test(partName) || /LIGHT(HALO|CONE|BEAM)/i.test(mat?.name ?? '')) mesh.defaultHidden = true;
    meshes.push(mesh);
  });
  if (!meshes.length) {
    // some Avatar models keep the near LOD empty (geometry starts at the next one)
    const next = x.lods.indexOf(lod) + 1;
    if (next > 0 && next < x.lods.length) return xbgMeshes(u, arc, matCache, next, x);
    throw new Error('XBG: нет примитивов ни в одном LOD');
  }
  return { x, lod, meshes, skinned, missing: x.materials.filter((_, i) => !mats[i]) };
}

/** Skinned meshes in the bind pose as static geometry (for levels): vertices via the model nodes' skin matrices. */
export function bakeBindPose(x: Xbg, meshes: Mesh[]): Mesh[] {
  if (!x.nodes.length) return meshes;
  const sk = new NodeSkeleton(xbgSkeletonNodes(x.nodes, x.o2bm.length ? o2bmNodes(x).frame : undefined));
  sk.pose(null, 0, false);
  return meshes.map((m) => {
    if (!m.skinned) return m;
    const pos = new Float32Array(m.pos.length), nor = new Float32Array(m.nor.length);
    for (let v = 0; v < m.vertexCount; v++) {
      const px = m.pos[v * 3]!, py = m.pos[v * 3 + 1]!, pz = m.pos[v * 3 + 2]!, nx = m.nor[v * 3]!, ny = m.nor[v * 3 + 1]!, nz = m.nor[v * 3 + 2]!;
      let ws = 0;
      for (let k = 0; k < 4; k++) {
        const w = m.weight[v * 4 + k]!;
        if (!w) continue;
        const M = sk.skinV[m.bone[v * 4 + k]!];
        if (!M) continue;
        ws += w;
        for (let c = 0; c < 3; c++) {
          pos[v * 3 + c]! += w * (M[c]! * px + M[4 + c]! * py + M[8 + c]! * pz + M[12 + c]!);
          nor[v * 3 + c]! += w * (M[c]! * nx + M[4 + c]! * ny + M[8 + c]! * nz);
        }
      }
      if (!ws) { pos[v * 3] = px; pos[v * 3 + 1] = py; pos[v * 3 + 2] = pz; nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz; }
      const l = Math.hypot(nor[v * 3]!, nor[v * 3 + 1]!, nor[v * 3 + 2]!) || 1;
      for (let c = 0; c < 3; c++) nor[v * 3 + c]! /= l;
    }
    return { ...m, pos, nor, skinned: false, bone: new Float32Array(0), weight: new Float32Array(0) };
  });
}

export async function loadXbg(main: VFile, ctx: LoadContext): Promise<Model> {
  const arc = main.archive ?? ctx.archives.find((a) => a.kind === 'dunia-fat' || a.kind === 'avatar-pak') ?? null;
  return buildXbgModel(arc, [{ path: main.path ?? main.name, name: main.name, u: new Uint8Array(await main.arrayBuffer()) }], `${arc?.kind === 'avatar-pak' ? 'Avatar: The Game' : 'Far Cry 2'} (Dunia): ${main.name}`);
}

export interface XbgPartInput { path: string; name: string; u: Uint8Array }

/**
 * A model from one .xbg or from several parts on one skeleton (Avatar kits): bones are joined by name, the first part's bind
 * pose wins; a later part whose vertex frame differs (offset of a shared bone) is moved into the first part's frame.
 */
export async function buildXbgModel(arc: Archive | null, inputs: XbgPartInput[], title: string, extraInfo: string[] = []): Promise<Model> {
  const matCache = new Map<string, Promise<XbmMaterial | null>>();
  const single = inputs.length === 1;
  const nodes: SkeletonNode[] = [], byName = new Map<string, number>(), meshes: Mesh[] = [], missing: string[] = [];
  let skinnedAny = false, skel: { path: string; bones: DuniaSkelBone[] } | null = null, firstX: Xbg | null = null, firstLod: XbgLod | null = null;
  for (const inp of inputs) {
    const r = await xbgMeshes(inp.u, arc, matCache);
    firstX ??= r.x; firstLod ??= r.lod;
    missing.push(...r.missing);
    const partTag = single ? '' : `${inp.name.replace(/\.xbg$/i, '')} · `;
    if (r.skinned && r.x.nodes.length) {
      skinnedAny = true;
      const frame = r.x.o2bm.length ? o2bmNodes(r.x).frame : undefined;
      const sn = xbgSkeletonNodes(r.x.nodes, frame);
      // the vertex frame of this part relative to the joined skeleton: offset(joined)⁻¹ · offset(part) of a shared bone
      let fix: Float64Array | null = null;
      for (let i = 0; i < sn.length && !fix; i++) {
        const j = byName.get(sn[i]!.name.toLowerCase());
        if (j !== undefined) {
          const F = mulCol(rigidInv(nodes[j]!.offset!), sn[i]!.offset!);
          if ([0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14].some((k) => Math.abs(F[k]! - (k % 5 === 0 ? 1 : 0)) > 1e-3)) fix = F;
          else break;
        }
      }
      const map = sn.map((n) => {
        const k = n.name.toLowerCase();
        let i = byName.get(k);
        if (i === undefined) { i = nodes.length; byName.set(k, i); nodes.push({ ...n, parent: n.parent >= 0 ? byName.get(sn[n.parent]!.name.toLowerCase()) ?? -1 : -1 }); }
        return i;
      });
      for (const m of r.meshes) {
        if (m.skinned) m.bone = m.bone.map((b) => map[b] ?? 0);
        if (fix) transformMesh(m, fix);
        m.name = partTag + m.name;
        meshes.push(m);
      }
      if (!skel && arc) {
        for (const c of skeletonCandidates(inp.path, r.x.nodes.some((n) => n.name === 'Pelvis'))) {
          const e = arc.lookup(c);
          if (!e || !e.size) continue;
          try { skel = { path: c, bones: parseSkeleton(await arc.read(e)) }; break; } catch { /* not a skeleton */ }
        }
      }
    } else {
      for (const m of r.meshes) { m.name = partTag + m.name; meshes.push(m); }
    }
  }
  const x = firstX!, lod = firstLod!;
  if (single) {
    const kitHidden = kitHiddenParts(meshes.map((m) => m.name.split(' · ')[0]!));
    for (const m of meshes) if (kitHidden.has(m.name.split(' · ')[0]!)) m.defaultHidden = true;
    if (kitHidden.size) extraInfo = [...extraInfo, `Кит персонажа: показан один вариант на слот, скрыто частей ${kitHidden.size} (включаются в списке мешей)`];
  }
  let skeleton: NodeSkeleton | null = null;
  if (skinnedAny) {
    let sn = nodes;
    if (skel) {
      const bones = skel.bones;
      sn = reparentNodes(sn, new Map(bones.filter((b) => b.parent >= 0).map((b) => [b.name.toLowerCase(), bones[b.parent]!.name.toLowerCase()])));
    }
    skeleton = new NodeSkeleton(sn);
  }
  const info = [title];
  if (single) {
    info.push(
      `LOD: ${x.lods.length} (показан ${x.lods.indexOf(lod) ? `${x.lods.indexOf(lod) + 1}-й` : 'ближний'}, до ${lod.dist} м), примитивов ${lod.prims.length}, вершин ${lod.buffers.reduce((s2, b) => s2 + b.vcount, 0)}${skinnedAny ? ', скин' : ''}`,
      `Узлов: ${x.nodes.length}, частей: ${new Set(lod.prims.map((p) => p.part)).size}, материалов: ${x.materials.length}`,
    );
  }
  info.push(...extraInfo);
  const miss = [...new Set(missing)];
  if (miss.length) info.push(`Не найдены материалы: ${miss.slice(0, 3).map((m) => m.split('\\').pop()).join(', ')}${miss.length > 3 ? '…' : ''}`);
  if (skel) info.push(`Скелет анимаций: ${skel.path.split('\\').slice(-2).join('\\')} (${skel.bones.length} костей)`);
  const model: Model = { meshes, skeleton, motions: [], bounds: skeleton ? skinnedBounds(skeleton, meshes) : boundsOf(meshes), info, defaultZUp: true };
  if (skeleton && skel) attachMabMotions(model, skeleton, skeleton.nodes.map((n) => n.name), skel);
  return model;
}

/** Positions and normals of a mesh through a rigid transform (column-major 4×4). */
function transformMesh(m: Mesh, X: ArrayLike<number>): void {
  const P = m.pos, N = m.nor;
  for (let i = 0; i < m.vertexCount; i++) {
    const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
    P[i * 3] = X[0]! * x + X[4]! * y + X[8]! * z + X[12]!; P[i * 3 + 1] = X[1]! * x + X[5]! * y + X[9]! * z + X[13]!; P[i * 3 + 2] = X[2]! * x + X[6]! * y + X[10]! * z + X[14]!;
    if (N.length) {
      const a = N[i * 3]!, b = N[i * 3 + 1]!, c = N[i * 3 + 2]!;
      N[i * 3] = X[0]! * a + X[4]! * b + X[8]! * c; N[i * 3 + 1] = X[1]! * a + X[5]! * b + X[9]! * c; N[i * 3 + 2] = X[2]! * a + X[6]! * b + X[10]! * c;
    }
  }
}

function attachMabMotions(model: Model, sk: NodeSkeleton, nodeNames: readonly string[], skel: { path: string; bones: DuniaSkelBone[] }): void {
  const byName = new Map(nodeNames.map((n, i) => [n.toLowerCase(), i]));
  const bones = skel.bones.map((b) => byName.get(b.name.toLowerCase()) ?? -1);
  // node world bind poses (by the skeleton hierarchy)
  const world: Float64Array[] = [];
  sk.nodes.forEach((n, i) => { world[i] = n.parent >= 0 ? mulCol(world[n.parent]!, n.local) : Float64Array.from(n.local); });
  const fix = new Map<number, Float64Array>();
  let root: { bone: number; rot: number[]; pos: number[] } | undefined;
  skel.bones.forEach((b, i) => {
    const n = bones[i]!;
    if (b.parent >= 0 || n < 0) return;
    const p = sk.nodes[n]!.parent;
    if (p >= 0) fix.set(i, rigidInv(world[p]!));
    // root pose in the animation frame comes from the model (for humans the pelvis bone in .skeleton sits at the origin)
    if (!root) root = { bone: i, rot: matQuat(world[n]!), pos: [world[n]![12]!, world[n]![13]!, world[n]![14]!] };
  });
  model.meta = { ...model.meta, duniaSkeleton: skel.path, duniaSkeletonBones: skel.bones.length };
  model.loadMotions = async (file) => {
    const u = new Uint8Array(await file.arrayBuffer());
    return [buildMabMotion(file.name.replace(/\.mab$/i, ''), parseMab(u), bones, fix, root)];
  };
}

/** Animations for the model (data on selection): every .mab in the skeleton folder and below. */
/**
 * Animations of a skeleton: path → name in the list, or null. Far Cry 2: the skeleton's own folder
 * (graphics\\characters\\_common\\animations\\…). Avatar keeps them apart: graphics\\av_characters\\avatar (and navi) →
 * animations\\avatar plus the riders' clips animations\\creatures\\<creature>\\navi_*; …\\corp → animations\\corporation;
 * graphics\\av_creatures\\<creature> → animations\\creatures\\<creature> without the riders' navi_* clips.
 */
export function mabNamer(skeletonPath: string): (path: string) => string | null {
  const parts = skeletonPath.replace(/\\/g, '/').toLowerCase().split('/');
  const own = parts.slice(0, -1).join('/') + '/';
  const rider = (p: string) => /^animations\/creatures\/[^/]+\/(.+\/)?navi_[^/]*\.mab$/.test(p);
  let extra: (p: string) => string | null = () => null;
  if (parts[0] === 'graphics' && parts[1] === 'av_characters' && parts[2]) {
    const dir = `animations/${parts[2] === 'corp' ? 'corporation' : 'avatar'}/`;
    const navi = parts[2] !== 'corp';
    extra = (p) => (p.startsWith(dir) ? p.slice(dir.length) : navi && rider(p) ? p.slice('animations/'.length) : null);
  } else if (parts[0] === 'graphics' && parts[1] === 'av_creatures' && parts[2]) {
    const dir = `animations/creatures/${parts[2]}/`;
    extra = (p) => (p.startsWith(dir) && !rider(p) ? p.slice(dir.length) : null);
  }
  return (p) => (p.startsWith(own) ? p.slice(own.length) : extra(p));
}

export function listMabMotions(model: Model, archive: Archive): NodeMotion[] {
  const sp = model.meta?.duniaSkeleton as string | undefined;
  if (!sp || !model.loadMotions) return [];
  const namer = mabNamer(sp);
  const out: NodeMotion[] = [];
  for (const e of archive.entries) {
    if (!e.path.endsWith('.mab')) continue;
    const rel = namer(e.path);
    if (rel === null) continue;
    out.push({ kind: 'node', name: rel.replace(/\.mab$/, ''), tps: 30, chan: new Map(), duration: 0, load: async () => (await model.loadMotions!(archive.fileOf(e)))[0]! } as NodeMotion);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}


/** Highest bone number used by a .mab (its four bone masks at 0x10), −1 if none. */
export function mabMaxBone(u: Uint8Array): number {
  if (u.length < 0x60) return -1;
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let m = -1;
  for (let k = 0; k < 4; k++) for (let w = 0; w < 5; w++) { const v = dv.getUint32(0x10 + k * 20 + w * 4, true); if (v) m = Math.max(m, w * 32 + 31 - Math.clz32(v)); }
  return m;
}

const SCRIPTED = 'animations/scripted_event/';
const scriptedCache = new WeakMap<Archive, Promise<Array<{ e: ArchiveEntry; max: number; name: string }>>>();
/** Cut-scene clips of every rig in one folder: their highest bone number, read once per archive. */
function scriptedClips(archive: Archive) {
  let p = scriptedCache.get(archive);
  if (!p) {
    p = Promise.all(archive.entries.filter((e) => e.path.startsWith(SCRIPTED) && e.path.endsWith('.mab')).map(async (e) => {
      let max = -1;
      try { max = mabMaxBone(await archive.read(e)); } catch { /* damaged */ }
      return { e, max, name: e.path.slice(e.path.lastIndexOf('/') + 1) };
    }));
    scriptedCache.set(archive, p);
  }
  return p;
}

/**
 * Avatar cut-scene clips (animations/scripted_event) for the model's rig. The folder mixes the rigs, so a clip goes by its
 * highest bone and name: a creature gets the clips named after it; the avatar/Na'vi rig (140 bones) those up to bone 100
 * and above; the RDA rig (93) those from bone 60 to 99 without a creature in the name (vehicles, doors and props are left out).
 */
export async function listScriptedMotions(model: Model, archive: Archive): Promise<NodeMotion[]> {
  const sp = (model.meta?.duniaSkeleton as string | undefined)?.replace(/\\/g, '/').toLowerCase();
  const bones = model.meta?.duniaSkeletonBones as number | undefined;
  if (!sp || !bones || !model.loadMotions || !archive.entries.some((e) => e.path.startsWith(SCRIPTED))) return [];
  const parts = sp.split('/');
  const creature = parts[1] === 'av_creatures' ? parts[2] ?? null : null;
  const creatures = new Set(archive.entries.filter((e) => e.path.startsWith('graphics/av_creatures/')).map((e) => e.path.split('/')[2]!));
  const named = (n: string) => [...creatures].some((c) => n.includes(c));
  const fits = (c: { max: number; name: string }) => {
    if (c.max < 0 || c.max >= bones) return false;
    if (creature) return c.name.includes(creature);
    if (parts[1] !== 'av_characters' || named(c.name)) return false;
    return bones > 100 ? c.max >= 100 : c.max >= 60 && c.max < 100;
  };
  return (await scriptedClips(archive)).filter(fits).map(({ e }) => ({
    kind: 'node', name: e.path.slice('animations/'.length).replace(/\.mab$/, ''), tps: 30, chan: new Map(), duration: 0,
    load: async () => (await model.loadMotions!(archive.fileOf(e)))[0]!,
  } as NodeMotion));
}
