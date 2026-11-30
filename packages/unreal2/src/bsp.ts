// Level BSP of Unreal Engine 1–2 maps (UModel): the polygons the engine draws — each BSP node with vertices is a convex
// polygon of a surface (texture, flags, texture axes). Built into meshes per texture.
//   UModel: UPrimitive (FBox, FSphere), Vectors, Points (FVector), Nodes (FBspNode), Surfs (FBspSurf), Verts (FVert)…
//   FBspNode (UE1): FPlane, ZoneMask u64, NodeFlags u8, iVertPool iSurf iBack iFront iPlane iCollisionBound iRenderBound
//     (compact), iZone[2] u8, NumVertices u8, iLeaf[2] i32. UE2 (UT2004): + ExclusiveSphereBound (FSphere) after the
//     indices, + iSection iFirstVertex iLightMap (i32) at the end.
//   FBspSurf UE1: Texture (object), PolyFlags u32, pBase vNormal vTextureU vTextureV iLightMap iBrushPoly (compact),
//     PanU PanV i16, Actor (object). UE2: Material, PolyFlags, pBase vNormal vTextureU vTextureV iBrushPoly, Actor,
//     FPlane, LightMapScale f32 (no panning).
//   FVert: pVertex, iSide (compact).
import type { UPackage, UReader } from './ue2pkg';

export interface BspNode { iVertPool: number; iSurf: number; numVerts: number }
export interface BspSurf { tex: number; flags: number; pBase: number; vU: number; vV: number; panU: number; panV: number }
export interface Bsp { vectors: Float32Array; points: Float32Array; nodes: BspNode[]; surfs: BspSurf[]; verts: Int32Array }

/** PolyFlags: invisible, portal, fake backdrop (sky): not drawn. */
export const PF = { Invisible: 0x1, Masked: 0x2, Translucent: 0x4, Modulated: 0x40, FakeBackdrop: 0x80, TwoSided: 0x100, Portal: 0x4000000, Mirrored: 0x8000000 } as const;

function vecs(r: UReader): Float32Array {
  const n = r.idx();
  if (n < 0 || n > 4_000_000) throw new Error(`BSP: число векторов ${n}`);
  r.need(n * 12);
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) out[i] = r.f32();
  return out;
}

/** Node layouts by package version: UE1 (≤ 69), then UE2 variants checked against the data. */
type NodeReader = (r: UReader) => BspNode;
export const nodeUe1: NodeReader = (r) => {
  r.bytes(16 + 8 + 1);
  const iVertPool = r.idx(), iSurf = r.idx();
  r.idx(); r.idx(); r.idx(); r.idx(); r.idx();
  r.u8v(); r.u8v();
  const numVerts = r.u8v();
  r.i32(); r.i32();
  return { iVertPool, iSurf, numVerts };
};

/** UE2 node; Unreal II (v110) has 16 more bytes after the sphere; Splinter Cell (v100) too, and no iLightMap at the end. */
const nodeUe2 = (extra: number, tail = 20, head = 16 + 8 + 1): NodeReader => (r) => {
  r.bytes(head);
  const iVertPool = r.idx(), iSurf = r.idx();
  r.idx(); r.idx(); r.idx(); r.idx(); r.idx();
  r.bytes(16 + extra);
  r.u8v(); r.u8v();
  const numVerts = r.u8v();
  r.bytes(tail);
  return { iVertPool, iSurf, numVerts };
};

/** Chaos Theory surface: as Splinter Cell, then 2 × i32, 4 indices, 4 floats (0.9, 1000, 1, 1), 20 bytes, i32. */
const surfCt = (r: UReader): BspSurf => { const s = surfSc(r); r.bytes(8); for (let k = 0; k < 4; k++) r.idx(); r.bytes(16 + 20 + 4); return s; };
/** Double Agent single player: the Chaos Theory surface with 3 more bytes at the end (… colour, two bytes, i32, f32, u8). */
const surfDa = (r: UReader): BspSurf => { const s = surfSc(r); r.bytes(8); for (let k = 0; k < 4; k++) r.idx(); r.bytes(16 + 27); return s; };

/** Splinter Cell surface: one more index before iBrushPoly, the plane, no LightMapScale. */
const surfSc = (r: UReader): BspSurf => {
  const tex = r.idx(), flags = r.u32(), pBase = r.idx();
  r.idx();
  const vU = r.idx(), vV = r.idx();
  r.idx(); r.idx(); r.idx();
  r.bytes(16);
  return { tex, flags, pBase, vU, vV, panU: 0, panV: 0 };
};

/**
 * Chaos Theory Versus (v175) surface: no iBrushPoly / Actor; the plane, then two floats (LightMapScale 32, 4…; Double
 * Agent v275: one float, and its nodes have 8 more bytes in the head: plane, i32, u64 zone mask, i32, flags). A portal
 * or mirror surface (PF_Portal 0x04000000, PF_Mirrored 0x08000000) carries its polygon: vertex count, Base, Normal, TextureU, TextureV, the vertices,
 * PolyFlags, Actor, Material, ItemName (name + hash), iLink, iBrushPoly, two floats.
 */
const surfVs = (tail: number) => (r: UReader): BspSurf => {
  const tex = r.idx(), flags = r.u32(), pBase = r.idx();
  r.idx();
  const vU = r.idx(), vV = r.idx();
  r.bytes(16 + tail);
  if (flags & 0x0c000000) {
    const n = r.idx();
    if (n < 0 || n > 64) throw new Error(`BSP: полигон портала ${n}`);
    r.bytes(48 + n * 12 + 4); r.idx(); r.idx(); r.idx(); r.idx(); r.idx(); r.idx(); r.bytes(tail);
  }
  return { tex, flags, pBase, vU, vV, panU: 0, panV: 0 };
};

const surfUe2 = (r: UReader): BspSurf => {
  const tex = r.idx(), flags = r.u32(), pBase = r.idx();
  r.idx();
  const vU = r.idx(), vV = r.idx();
  r.idx(); r.idx();
  r.bytes(16 + 4);
  return { tex, flags, pBase, vU, vV, panU: 0, panV: 0 };
};

export const surfUe1 = (r: UReader): BspSurf => {
  const tex = r.idx(), flags = r.u32(), pBase = r.idx();
  r.idx();
  const vU = r.idx(), vV = r.idx();
  r.idx(); r.idx();
  const panU = r.dv.getInt16(r.pos, true), panV = r.dv.getInt16(r.pos + 2, true);
  r.pos += 4;
  r.idx();
  return { tex, flags, pBase, vU, vV, panU, panV };
};

/**
 * BSP of early Unreal packages (version < 62): the Model keeps object references (Vectors, Points, BspNodes, BspSurfs,
 * Verts) after FBox (25 bytes) and FSphere (12 bytes there: no radius); each such object is its properties, then num, max (i32) and the
 * elements in the UE1 layout.
 */
export async function readBspOld(pkg: UPackage, r: UReader): Promise<Bsp> {
  r.bytes(25 + 12);
  const refs = [r.idx(), r.idx(), r.idx(), r.idx(), r.idx()];
  const body = async <T>(ref: number, cls: string, fn: (x: UReader) => T): Promise<T[]> => {
    const e = ref > 0 ? pkg.exports[ref - 1] : undefined;
    if (!e || e.className !== cls) throw new Error(`BSP: ожидался объект ${cls}`);
    const x = await pkg.reader(e);
    x.u8v(); // properties: None
    const n = x.i32(); x.i32();
    if (n < 0 || n > 8_000_000) throw new Error(`BSP: ${cls} ${n}`);
    const out: T[] = [];
    for (let i = 0; i < n; i++) out.push(fn(x));
    return out;
  };
  const vec = (x: UReader) => [x.f32(), x.f32(), x.f32()];
  const vectors = Float32Array.from((await body(refs[0]!, 'Vectors', vec)).flat()), points = Float32Array.from((await body(refs[1]!, 'Vectors', vec)).flat());
  const nodes = await body(refs[2]!, 'BspNodes', nodeUe1), surfs = await body(refs[3]!, 'BspSurfs', surfUe1);
  const verts = Int32Array.from(await body(refs[4]!, 'Verts', (x) => { const v = x.idx(); x.idx(); return v; }));
  return { vectors, points, nodes, surfs, verts };
}

/** Read the BSP of a Model object (after its properties). */
export function readBsp(pkg: UPackage, r: UReader): Bsp {
  r.bytes(25 + 16); // BoundingBox, BoundingSphere
  const vectors = vecs(r), points = vecs(r);
  const ue2 = pkg.ver > 69, start = r.pos;
  // UE2 node layouts differ between games: the first one whose data adds up
  let err: unknown = null;
  const layouts: Array<[NodeReader, (r: UReader) => BspSurf]> = pkg.scda ? [[nodeUe2(16, 16, 16 + 4 + 8 + 8 + 1), surfDa], [nodeUe2(16, 16, 16 + 4 + 8 + 8 + 1), surfCt]] : pkg.sct ? [[nodeUe2(16, 16, 16 + 4 + 8 + 8 + 1), surfCt]] : pkg.vs ? [[nodeUe2(16), surfVs(8)], [nodeUe2(16, 20, 33), surfVs(4)], [nodeUe2(16, 20, 33), surfVs(8)], [nodeUe2(16), surfVs(4)]] : pkg.sc ? [[nodeUe2(16, 16), surfSc]] : ue2 ? [[nodeUe2(0), surfUe2], [nodeUe2(16), surfUe2]] : [[nodeUe1, surfUe1]];
  for (const [layout, surf] of layouts) {
    r.pos = start;
    try { return bspTail(pkg, r, vectors, points, layout, surf); } catch (e) { err = e; }
  }
  throw err;
}

function bspTail(pkg: UPackage, r: UReader, vectors: Float32Array, points: Float32Array, node: NodeReader, surf: (r: UReader) => BspSurf): Bsp {
  const nodes = r.arr(node, 2_000_000);
  const surfs = r.arr(surf, 2_000_000);
  const nv = r.idx();
  if (nv < 0 || nv > 8_000_000) throw new Error(`BSP: число вершин ${nv}`);
  const verts = new Int32Array(nv);
  for (let i = 0; i < nv; i++) { verts[i] = r.idx(); r.idx(); }
  // a layout check: every node's vertices and surface must exist
  const np = points.length / 3;
  let bad = 0;
  for (const n of nodes) {
    if (!n.numVerts) continue;
    if (n.iVertPool < 0 || n.iVertPool + n.numVerts > nv || n.iSurf < 0 || n.iSurf >= surfs.length) { bad++; continue; }
    for (let k = 0; k < n.numVerts; k++) { const v = verts[n.iVertPool + k]!; if (v < 0 || v >= np) { bad++; break; } }
  }
  if (bad > nodes.length / 50) throw new Error(`BSP: узлы модели не сходятся с вершинами (v${pkg.ver}/${pkg.lic}, ${bad} из ${nodes.length})`);
  return { vectors, points, nodes, surfs, verts };
}

export interface BspPolys {
  /** By surface texture (object reference in the package): positions (game units), texture coordinates in texels, triangles. */
  groups: Map<number, { pos: number[]; uv: number[]; idx: number[]; flags: number }>;
  polys: number;
}

/** Fan-triangulated polygons of the drawn nodes, grouped by texture; UV in texels (divide by the texture size). */
export function bspPolys(b: Bsp): BspPolys {
  const groups: BspPolys['groups'] = new Map();
  let polys = 0;
  const P = b.points, V = b.vectors;
  for (const n of b.nodes) {
    if (n.numVerts < 3) continue;
    const s = b.surfs[n.iSurf];
    if (!s || s.flags & (PF.Invisible | PF.Portal | PF.FakeBackdrop)) continue;
    let g = groups.get(s.tex);
    if (!g) groups.set(s.tex, (g = { pos: [], uv: [], idx: [], flags: s.flags }));
    const base = g.pos.length / 3, b0 = s.pBase * 3, u0 = s.vU * 3, v0 = s.vV * 3;
    let ok = 0;
    for (let k = 0; k < n.numVerts; k++) {
      const pi = b.verts[n.iVertPool + k];
      if (pi === undefined || pi * 3 + 2 >= P.length) break;
      const x = P[pi * 3]!, y = P[pi * 3 + 1]!, z = P[pi * 3 + 2]!;
      const dx = x - P[b0]!, dy = y - P[b0 + 1]!, dz = z - P[b0 + 2]!;
      g.pos.push(x, y, z);
      g.uv.push(dx * V[u0]! + dy * V[u0 + 1]! + dz * V[u0 + 2]! + s.panU, dx * V[v0]! + dy * V[v0 + 1]! + dz * V[v0 + 2]! + s.panV);
      ok++;
    }
    for (let k = 1; k + 1 < ok; k++) g.idx.push(base, base + k, base + k + 1);
    polys++;
  }
  return { groups, polys };
}

/** The level's BSP model: the largest Model in the package (brushes have their own small models). */
export function levelModel(pkg: UPackage): number {
  let best = -1, size = 0;
  pkg.exports.forEach((e, i) => { if (e.className === 'Model' && e.size > size) { size = e.size; best = i; } });
  return best;
}
