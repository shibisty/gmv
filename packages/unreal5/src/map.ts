// Levels of UE5 games (.umap; S.T.A.L.K.E.R. 2: World Partition cells). Static mesh components are placed by their
// transform chain (RelativeLocation / RelativeRotation / RelativeScale3D up the AttachParent links); instanced static mesh
// components add their per-instance transforms. Everything is merged by material through the core LevelBuilder.
import { boundsOf } from '@gmvjs/core/geometry';
import { half } from '@gmvjs/core/binary';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { DecodedImage, Mesh, Model } from '@gmvjs/core/types';
import { landscapeGrid, landscapeMesh, landscapePart } from './landscape';
import { bendParts, splineParams } from './spline';
import { FOLIAGE_TYPES, foliageMeshes, foliageSpan, foliageTransforms, type FoliageType } from './foliage';
import type { ObjRef, Props, Reader, Value } from './props';
import type { ZenPackage } from './zen';

/** 4×4 matrix by rows (row vector × M, translation in the last row), as LevelBuilder takes it. */
export type Mat = number[];
export const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function mul(a: Mat, b: Mat): Mat {
  const o = new Array<number>(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[i * 4 + j] = a[i * 4]! * b[j]! + a[i * 4 + 1]! * b[4 + j]! + a[i * 4 + 2]! * b[8 + j]! + a[i * 4 + 3]! * b[12 + j]!;
  return o;
}

/** UE transform: scale, then rotation (Pitch, Yaw, Roll in degrees, FRotator), then translation. */
export function transform(loc: ArrayLike<number>, rot: ArrayLike<number>, scale: ArrayLike<number>): Mat {
  const r = Math.PI / 180, P = rot[0]! * r, Y = rot[1]! * r, R = rot[2]! * r;
  const sp = Math.sin(P), cp = Math.cos(P), sy = Math.sin(Y), cy = Math.cos(Y), sr = Math.sin(R), cr = Math.cos(R);
  const x = [cp * cy, cp * sy, sp], y = [sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp], z = [-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp];
  const [s0, s1, s2] = [scale[0]!, scale[1]!, scale[2]!];
  return [x[0]! * s0, x[1]! * s0, x[2]! * s0, 0, y[0]! * s1, y[1]! * s1, y[2]! * s1, 0, z[0]! * s2, z[1]! * s2, z[2]! * s2, 0, loc[0]!, loc[1]!, loc[2]!, 1];
}

/** Rows 0..2 of a parent matrix (12 values) without its rotation and/or scale. */
function normalizedRows(P: Mat, noRot: boolean, noScale: boolean): number[] {
  const out: number[] = [];
  for (let i = 0; i < 3; i++) {
    const len = Math.hypot(P[i * 4]!, P[i * 4 + 1]!, P[i * 4 + 2]!) || 1, k = noScale ? 1 / len : 1;
    if (noRot) out.push(...[0, 1, 2].map((j) => (j === i ? (noScale ? 1 : len) : 0)), 0);
    else out.push(P[i * 4]! * k, P[i * 4 + 1]! * k, P[i * 4 + 2]! * k, 0);
  }
  return out;
}

/** UE is left-handed: mirror Y for display (as single meshes are shown). */
export const MIRROR_Y: Mat = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/**
 * Per-instance transforms of an instanced static mesh component as S.T.A.L.K.E.R. 2 stores them after the properties:
 * a few flags, then u8, i32 element size 40, i32 count; each instance is a 3×4 rotation/scale matrix in half floats
 * (rows X, Y, Z with a padding column) and the translation as three floats plus 1.0; then the custom data floats
 * (i32 4, i32 count × NumCustomDataFloats). Returns null when the layout is not found.
 */
export function readPackedInstances(r: Reader, numCustom: number): Mat[] | null {
  const d = r.d, end = r.end;
  for (let p = r.p; p + 9 <= Math.min(end, r.p + 1024); p++) {
    if (d.getUint8(p) !== 3) continue;
    if (d.getInt32(p + 1, true) !== 40) continue;
    const n = d.getInt32(p + 5, true), at = p + 9, after = at + 40 * n;
    if (n < 0 || after > end) continue;
    if (numCustom > 0 && (after + 8 > end || d.getInt32(after, true) !== 4 || d.getInt32(after + 4, true) !== n * numCustom)) continue;
    const out: Mat[] = [];
    for (let i = 0; i < n; i++) {
      const q = at + i * 40, h = (k: number) => half(d.getUint16(q + k * 2, true)), f = (k: number) => d.getFloat32(q + 24 + k * 4, true);
      out.push([h(0), h(1), h(2), 0, h(4), h(5), h(6), 0, h(8), h(9), h(10), 0, f(0), f(1), f(2), 1]);
    }
    return out;
  }
  return null;
}

/** What the map loader needs from the game: component properties and meshes with textures (UE axes). */
export interface MapSource {
  /** Exports with their class names, properties and readers positioned after the properties (null when unreadable). */
  /** Component exports: properties merged over their archetypes; `from` = package whose references a property uses. */
  components(pkg: ZenPackage): Promise<Array<{ index: number; name: string; cls: string; props: Props; r: Reader; from?: Record<string, ZenPackage> } | { index: number; name: string; cls: string; error: string }>>;
  className(e: ZenPackage['exports'][number]): string | null;
  refTarget(pkg: ZenPackage, ref: ObjRef | null | undefined): { package: string; hash?: bigint; export?: number } | null;
  /** Mesh sections in UE axes with base colour textures; `lod` = LOD index (clamped to the last). */
  meshParts(name: string, hash: bigint | undefined, overrides: Array<string | null>, lod?: number): Promise<Mesh[] | null>;
  exportProps(pkg: ZenPackage, index: number): Props | null;
  readBulk(pkg: ZenPackage, offset: number, size: number): Promise<Uint8Array>;
  /** A texture by reference (exports of this package included), at most `size` pixels. */
  textureRef(pkg: ZenPackage, ref: ObjRef | null | undefined, size: number): Promise<DecodedImage | null>;
}

/** A colour map over the whole landscape (S.T.A.L.K.E.R. 2: the terrain HLOD diffuse texture). */
export interface TerrainColor {
  /** Part of the texture, rect in 0..1, at most `size` pixels. */
  region(rect: [number, number, number, number], size: number): Promise<DecodedImage | null>;
  /** Landscape quads the texture covers on each side (from quad 0). */
  quads: number;
}

export interface MapOptions {
  terrainColor?: TerrainColor | null;
  /** Keep every n-th landscape vertex (1 = full detail). */
  terrainStep?: number;
  /** Baked foliage types to show (default: trees and bushes; grass only for small counts). */
  foliage?: FoliageType[];
  /** Most foliage triangles per actor (streaming: lower than for a cell opened alone). */
  foliageBudget?: number;
  /** LOD of the static meshes (streaming: coarser for far cells). */
  meshLod?: number;
  /** Return an empty model instead of failing when the cell has nothing to show (streaming). */
  allowEmpty?: boolean;
  /** Cells of the other content grids over the same area, and the area (UE axes XY box). */
  area?: () => Promise<{ cells: Array<{ pkg: ZenPackage; grid: string }>; box: [number, number, number, number] } | null>;
  /** Level packages of the terrain grid covering a world XY box (UE axes), for cells without their own landscape. */
  terrainFor?: (box: [number, number, number, number]) => Promise<ZenPackage[]>;
}

const MESH_CLASS = /StaticMeshComponent$/;
const vec = (v: Value | undefined, d: number[]): number[] => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? (v as number[]) : d);

type Comp = Awaited<ReturnType<MapSource['components']>>[number];
type GoodComp = Exclude<Comp, { error: string }>;

/** Components of a level package and their world matrices (AttachParent chains, memoized). */
async function componentWorld(src: MapSource, pkg: ZenPackage): Promise<{ comps: Comp[]; worldOf: (i: number) => Mat }> {
  const comps = await src.components(pkg);
  const byIndex = new Map(comps.map((c) => [c.index, c]));
  const world = new Map<number, Mat>();
  const worldOf = (i: number, depth = 0): Mat => {
    const hit = world.get(i);
    if (hit) return hit;
    const c = byIndex.get(i);
    if (!c || 'error' in c || depth > 64) return IDENTITY;
    const p = c.props;
    const local = transform(vec(p.RelativeLocation, [0, 0, 0]), vec(p.RelativeRotation, [0, 0, 0]), vec(p.RelativeScale3D, [1, 1, 1]));
    // an AttachParent inherited from an archetype points into the Blueprint package, not this level
    const parent = c.from?.AttachParent ? undefined : (p.AttachParent as ObjRef | undefined);
    let m = local;
    if (parent && parent.ref > 0) {
      // absolute location / rotation / scale (USceneComponent flags) ignore that part of the parent
      const P = worldOf(parent.ref - 1, depth + 1), absR = p.bAbsoluteRotation === true, absS = p.bAbsoluteScale === true;
      // the flags may come from class defaults (not saved): a child at its parent's world position far from the
      // origin is placed absolutely (baked cable meshes of S.T.A.L.K.E.R. 2)
      const same = Math.hypot(local[12]! - P[12]!, local[13]! - P[13]!, local[14]! - P[14]!) < 1 && Math.hypot(P[12]!, P[13]!, P[14]!) > 1000;
      const absL = p.bAbsoluteLocation === true || same;
      if (absL && absR && absS) m = local;
      else {
        m = mul(local, absR || absS ? [...normalizedRows(P, absR, absS), P[12]!, P[13]!, P[14]!, 1] : P);
        if (absL) { m[12] = local[12]!; m[13] = local[13]!; m[14] = local[14]!; }
      }
    }
    world.set(i, m);
    return m;
  };
  return { comps, worldOf: (i) => worldOf(i) };
}

/**
 * Landscape components of a package into the builder. `clip`: world XY box (UE axes) to keep, for terrain shown under
 * another cell. Returns the number of components added.
 */
async function addLandscape(B: LevelBuilder, src: MapSource, pkg: ZenPackage, opts: MapOptions, clip?: [number, number, number, number]): Promise<number> {
  const { comps, worldOf } = await componentWorld(src, pkg);
  const lands = comps.filter((c): c is GoodComp => c.cls === 'LandscapeComponent' && !('error' in c));
  const built = await Promise.all(lands.map(async (c) => {
    const g = landscapeGrid(c.props), M = worldOf(c.index);
    // component quads inside the clip box (landscapes are axis-aligned: x along M0, y along M5)
    let q: [number, number, number, number] = [0, 0, g.size, g.size];
    if (clip) {
      const a = (clip[0] - M[12]!) / M[0]!, b = (clip[2] - M[12]!) / M[0]!, c2 = (clip[1] - M[13]!) / M[5]!, d = (clip[3] - M[13]!) / M[5]!;
      q = [Math.max(0, Math.floor(Math.min(a, b))), Math.max(0, Math.floor(Math.min(c2, d))), Math.min(g.size, Math.ceil(Math.max(a, b))), Math.min(g.size, Math.ceil(Math.max(c2, d)))];
      if (q[2] <= q[0] || q[3] <= q[1]) return null;
    }
    const hm = await src.textureRef(pkg, c.props.HeightmapTexture as ObjRef, 4096).catch(() => null);
    if (!hm?.rgba) return null;
    const part = landscapePart(c.name, landscapeMesh(g, hm, opts.terrainStep ?? 1, q));
    const tc = opts.terrainColor, bx = Number(c.props.SectionBaseX ?? 0) + q[0], by = Number(c.props.SectionBaseY ?? 0) + q[1];
    const w = q[2] - q[0], h = q[3] - q[1];
    if (tc) {
      const img = await tc.region([bx / tc.quads, by / tc.quads, (bx + w) / tc.quads, (by + h) / tc.quads], Math.max(w, h)).catch(() => null);
      if (img) { part.image = img; part.texture = `terrain@${pkg.name}:${bx},${by}`; delete part.color; }
    }
    return { c, part, M };
  }));
  let n = 0;
  for (const t of built) {
    if (!t) continue;
    const pi = B.proto(t.c.name, [t.part], 'ue5-landscape', (p) => (p.image ? 'Ландшафт' : 'Ландшафт (без цвета)'));
    B.place(pi, [t.part], mul(t.M, MIRROR_Y), t.c.name, 'Landscape');
    n++;
  }
  return n;
}

/** LODs used for baked foliage (counts are large): trees, bushes, grass. */
const FOLIAGE_LOD: Record<FoliageType, number> = { TreeBakedFoliage: 3, BushBakedFoliage: 3, GrassBakedFoliage: 9 };
/** Most foliage triangles added to one scene, and the triangle budget a region keeps foliage within. */
const FOLIAGE_TRIS = 6_000_000, TOTAL_TRIS = 10_000_000;

/**
 * Exports of some classes with their transforms, without archetypes and without the other components (cheap: terrain
 * cells hold hundreds of components that a landscape does not need). Model space = UE axes.
 */
export function lightComponents(src: MapSource, pkg: ZenPackage, cls: RegExp): Array<{ index: number; name: string; props: Props; M: Mat }> {
  const memo = new Map<number, Mat>();
  const worldOf = (i: number, depth = 0): Mat => {
    const hit = memo.get(i);
    if (hit) return hit;
    const p = depth > 32 ? null : src.exportProps(pkg, i);
    if (!p) return IDENTITY;
    const local = transform(vec(p.RelativeLocation, [0, 0, 0]), vec(p.RelativeRotation, [0, 0, 0]), vec(p.RelativeScale3D, [1, 1, 1]));
    const parent = p.AttachParent as ObjRef | undefined, m = parent && parent.ref > 0 ? mul(local, worldOf(parent.ref - 1, depth + 1)) : local;
    memo.set(i, m);
    return m;
  };
  const out: Array<{ index: number; name: string; props: Props; M: Mat }> = [];
  pkg.exports.forEach((e, index) => {
    if (!cls.test(src.className(e) ?? '')) return;
    const props = src.exportProps(pkg, index);
    if (props) out.push({ index, name: e.name, props, M: worldOf(index) });
  });
  return out;
}

/** Grid of a World Partition cell package: `<Grid>_L0_X<i>Y<j>`. */
export const gridOf = (name: string): string => /([^/]+?)_L\d+_X-?\d+Y-?\d+(?:_DL\w+)?$/.exec(name)?.[1] ?? '';

async function addFoliage(B: LevelBuilder, src: MapSource, pkg: ZenPackage, worldOf: (i: number) => Mat, opts: MapOptions, distinct: Set<string>,
  keepAt: (M: Mat) => boolean, budgetTris: number, layer?: string):
  Promise<{ instances: number; summary: string; skipped: string; places: Mat[]; distant: number }> {
  const res = { instances: 0, summary: '', skipped: '', places: [] as Mat[], distant: 0 };
  const counts = new Map<string, number>();
  let dropped = 0, grassOff = 0, budget = Math.min(FOLIAGE_TRIS, budgetTris, opts.foliageBudget ?? Infinity);
  for (const [index, e] of pkg.exports.entries()) {
    if (src.className(e) !== 'BakedFoliageActor') continue;
    const props = src.exportProps(pkg, index);
    if (!props) continue;
    const meshes = foliageMeshes(props);
    // distant trees are camera-facing billboards (the material turns the cards): their geometry alone is misleading
    if (props.bIsDistantTrees === true) { res.distant += meshes.reduce((n, m) => n + m.subs.reduce((k, s) => k + s.num, 0), 0); continue; }
    // the actor sits at the corner of the landscape component it covers (section base in quads of 1 m)
    const root = props.RootComponent as ObjRef | undefined;
    const A = props.ComponentSectionBaseX !== undefined || !(root && root.ref > 0)
      ? transform([Number(props.ComponentSectionBaseX ?? 0) * 100, Number(props.ComponentSectionBaseY ?? 0) * 100, 0], [0, 0, 0], [1, 1, 1])
      : worldOf(root.ref - 1);
    const extent = Number(props.ComponentSizeQuads ?? 0) * 100 || 25400;
    const span = foliageSpan(meshes, pkg.bulk);
    if (!span) continue;
    const data = await src.readBulk(pkg, span.offset, span.size);
    // instance matrices of every mesh inside the area (subcomponent cells split the actor's square)
    const placed = meshes.map((m) => {
      const side = Math.max(1, Math.round(Math.sqrt(m.subs[0]?.cells ?? 1))), out: Mat[] = [];
      for (const s of m.subs) {
        const e2 = pkg.bulk[s.bulk];
        if (!e2 || !s.num) continue;
        for (const T of foliageTransforms(s, data.subarray(e2.offset - span.offset, e2.offset - span.offset + e2.size), extent / side)) {
          const M = mul(mul(T, A), MIRROR_Y);
          if (keepAt(M)) out.push(M);
        }
      }
      return out;
    });
    const count = (t: FoliageType) => meshes.reduce((n, m, i) => n + (m.type === t ? placed[i]!.length : 0), 0);
    const types = new Set<FoliageType>(opts.foliage ?? ['TreeBakedFoliage', 'BushBakedFoliage', ...(count('GrassBakedFoliage') <= 20000 ? ['GrassBakedFoliage' as const] : [])]);
    if (!types.has('GrassBakedFoliage')) grassOff += count('GrassBakedFoliage');
    const use = meshes.map((m, i) => ({ m, list: placed[i]! })).filter((x) => types.has(x.m.type) && x.list.length);
    const parts = await Promise.all(use.map(({ m }) => src.meshParts(m.mesh, undefined, [], Math.max(FOLIAGE_LOD[m.type], opts.meshLod ?? 0)).catch(() => null)));
    // triangle budget: trees first, then bushes, then grass; a type over the rest of it is thinned out evenly
    const trisOf = (ps: Mesh[] | null) => (ps ?? []).reduce((n, p) => n + p.indices.length / 3, 0);
    const keepOf = new Map<FoliageType, number>();
    for (const t of FOLIAGE_TYPES) {
      const want = use.reduce((n, x, i) => n + (x.m.type === t ? trisOf(parts[i]!) * x.list.length : 0), 0);
      keepOf.set(t, want > budget ? Math.max(0, budget) / want : 1);
      budget -= Math.min(want, Math.max(0, budget));
    }
    use.forEach(({ m, list }, i) => {
      const keep = keepOf.get(m.type) ?? 1, ps = parts[i];
      if (!ps?.length) return;
      distinct.add(m.mesh);
      const name = m.mesh.split('/').pop()!, pi = B.proto(name, ps, 'ue5', (p) => p.name);
      let acc = 0;
      for (const M of list) {
        acc += keep;
        if (acc < 1) { dropped++; continue; }
        acc -= 1;
        B.place(pi, ps, M, name, layer ?? m.type);
        if (res.places.length < 2000) res.places.push(M);
        res.instances++;
        counts.set(m.type, (counts.get(m.type) ?? 0) + 1);
      }
    });
  }
  const names: Record<string, string> = { TreeBakedFoliage: 'деревья', BushBakedFoliage: 'кусты', GrassBakedFoliage: 'трава' };
  res.summary = [...counts].map(([k, n]) => `${names[k]} ${n}`).join(', ');
  res.skipped = [grassOff ? `трава не показана (${grassOff})` : '', dropped ? `прорежено ${dropped}` : ''].filter(Boolean).join(', ');
  return res;
}

/**
 * Parts with the engine's default material: helper shapes of the level (fog volumes, blockout cubes) whose look comes
 * from a material instance made at runtime, or which are not drawn in the game at all.
 */
const visiblePart = (p: Mesh) => !/WorldGridMaterial$/i.test(p.texture ?? p.name);

export async function loadMap(src: MapSource, pkg: ZenPackage, opts: MapOptions = {}): Promise<Model> {
  // the cell, and with a region the same area of the other content grids
  const area = opts.area ? await opts.area().catch(() => null) : null;
  const cells: Array<{ pkg: ZenPackage; grid: string; clip?: [number, number, number, number] }> = [{ pkg, grid: gridOf(pkg.name) }];
  for (const x of area?.cells ?? []) cells.push({ pkg: x.pkg, grid: x.grid, clip: area!.box });
  // objects of the other cells: those standing in the area (a margin for ones whose pivot is just outside)
  const near = (M: Mat, clip?: [number, number, number, number]) => !clip || inClip(M, [clip[0] - 1000, clip[1] - 1000, clip[2] + 1000, clip[3] + 1000]);
  // placements grouped by mesh + material overrides
  const groups = new Map<string, { mesh: { package: string; hash?: bigint }; overrides: Array<string | null>; place: Array<{ M: Mat; name: string; layer: string }> }>();
  let noMesh = 0, badInstances = 0, unreadable = 0, components = 0, instances = 0;
  const splines: Array<{ c: GoodComp; mesh: { package: string; hash?: bigint }; overrides: Array<string | null>; M: Mat; layer: string }> = [];
  const worlds = new Map<ZenPackage, { comps: Comp[]; worldOf: (i: number) => Mat }>();
  const inClip = (M: Mat, clip?: [number, number, number, number]) => !clip || (M[12]! >= clip[0] && M[12]! <= clip[2] && -M[13]! >= clip[1] && -M[13]! <= clip[3]);
  for (const cell of cells) {
    const cw = await componentWorld(src, cell.pkg);
    worlds.set(cell.pkg, cw);
    const { comps, worldOf } = cw, p = cell.pkg, layerOf = (cls: string) => (area ? cell.grid : cls);
    for (const c of comps) {
      if (!MESH_CLASS.test(c.cls) && c.cls !== 'SplineMeshComponent') continue;
      if ('error' in c) { unreadable++; continue; }
      const mesh = src.refTarget(c.from?.StaticMesh ?? p, c.props.StaticMesh as ObjRef);
      if (!mesh) { noMesh++; continue; }
      if (c.props.bVisible === false || c.props.bHiddenInGame === true) continue;
      const overrides = ((c.props.OverrideMaterials as ObjRef[] | undefined) ?? []).map((o) => {
        // dynamic material instances made in the level (exports) are not loadable assets: keep the mesh's own material
        const t = src.refTarget(c.from?.OverrideMaterials ?? p, o);
        return t && t.export === undefined ? t.package : null;
      });
      const pivotNear = near(mul(worldOf(c.index), MIRROR_Y), cell.clip);
      if (c.cls === 'SplineMeshComponent') {
        if (!pivotNear) continue;
        splines.push({ c, mesh, overrides, M: mul(worldOf(c.index), MIRROR_Y), layer: layerOf(c.cls) });
        components++; instances++;
        continue;
      }
      const key = `${mesh.package}|${overrides.join(',')}`;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { mesh, overrides, place: [] }));
      const W = worldOf(c.index);
      components++;
      if (/Instanced/.test(c.cls)) {
        const list = readPackedInstances(c.r, Number(c.props.NumCustomDataFloats ?? 0));
        if (!list) { badInstances++; continue; }
        for (const I of list) {
          const M = mul(mul(I, W), MIRROR_Y);
          if (!near(M, cell.clip)) continue;
          g.place.push({ M, name: c.name, layer: layerOf(c.cls) });
          instances++;
        }
      } else if (pivotNear) {
        g.place.push({ M: mul(W, MIRROR_Y), name: c.name, layer: layerOf(c.cls) });
        instances++;
      }
    }
  }
  const B = new LevelBuilder();
  let missing = 0;
  const distinct = new Set<string>();
  const placesBox: Mat[] = [];
  const list = [...groups.values()].filter((g) => g.place.length);
  const loaded: Array<{ g: (typeof list)[number]; parts: Mesh[] | null }> = [];
  let next = 0, firstError: string | undefined, firstMissing: string | undefined;
  // a few packages at a time: a cell references hundreds of meshes
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < list.length) { const g = list[next++]!; loaded.push({ g, parts: await src.meshParts(g.mesh.package, g.mesh.hash, g.overrides, opts.meshLod ?? 0).catch((e: Error) => { firstError ??= `${g.mesh.package}: ${e.message}`; return null; }) }); }
  }));
  loaded.sort((a, b) => list.indexOf(a.g) - list.indexOf(b.g));
  for (const l of loaded) if (l.parts) l.parts = l.parts.filter(visiblePart);
  for (const { g, parts } of loaded) {
    if (!parts?.length) { missing++; firstMissing ??= g.mesh.package; continue; }
    distinct.add(g.mesh.package);
    const pi = B.proto(g.mesh.package.split('/').pop()!, parts, 'ue5', (p) => p.name);
    for (const pl of g.place) B.place(pi, parts, pl.M, pl.name, pl.layer);
  }
  // spline meshes: each one its own bent copy of the mesh
  for (const sp of splines) {
    const parts = (await src.meshParts(sp.mesh.package, sp.mesh.hash, sp.overrides, opts.meshLod ?? 0).catch(() => null))?.filter(visiblePart);
    if (!parts?.length) { missing++; firstMissing ??= sp.mesh.package; continue; }
    distinct.add(sp.mesh.package);
    const bent = bendParts(parts, splineParams(sp.c.props));
    const pi = B.proto(`${sp.mesh.package.split('/').pop()} (сплайн)`, bent, 'ue5', (p) => p.name);
    B.place(pi, bent, sp.M, sp.c.name, sp.layer);
  }
  // baked foliage actors (S.T.A.L.K.E.R. 2): quantized instance transforms in the level's bulk data
  const fol = { instances: 0, distant: 0, summary: [] as string[], skipped: [] as string[] };
  for (const cell of cells) {
    const w = worlds.get(cell.pkg)!;
    const f = await addFoliage(B, src, cell.pkg, w.worldOf, opts, distinct, (M) => inClip(M, cell.clip), Math.max(1_500_000, TOTAL_TRIS - B.tris), area ? cell.grid : undefined);
    for (const M of f.places) placesBox.push(M);
    fol.instances += f.instances; fol.distant += f.distant;
    if (f.summary) fol.summary.push(f.summary);
    if (f.skipped) fol.skipped.push(f.skipped);
  }
  // landscape: of this cell, or the terrain cells under its content (a margin around it)
  let terrain = await addLandscape(B, src, pkg, opts), terrainCells = 0;
  if (!terrain && opts.terrainFor && (components || fol.instances)) {
    const box = area ? [...area.box] : [Infinity, Infinity, -Infinity, -Infinity];
    if (!area) for (const M of [...[...groups.values()].flatMap((g) => g.place.map((pl) => pl.M)), ...placesBox]) {
      const x = M[12]!, y = -M[13]!;   // back to UE axes
      box[0] = Math.min(box[0]!, x); box[1] = Math.min(box[1]!, y); box[2] = Math.max(box[2]!, x); box[3] = Math.max(box[3]!, y);
    }
    const margin = area ? 0 : Math.max(2000, 0.15 * Math.max(box[2]! - box[0]!, box[3]! - box[1]!));
    const clip: [number, number, number, number] = [box[0]! - margin, box[1]! - margin, box[2]! + margin, box[3]! + margin];
    for (const t of await opts.terrainFor(clip).catch(() => [])) {
      const n = await addLandscape(B, src, t, opts, clip);
      if (n) { terrain += n; terrainCells++; }
    }
  }
  const meshes = B.build();
  if (!meshes.length && opts.allowEmpty) return { meshes, skeleton: null, motions: [], bounds: { min: [0, 0, 0], max: [0, 0, 0] }, defaultZUp: true, info: [] };
  if (!meshes.length) {
    const skip = /^(Level|Model|World|WorldSettings|NavigationSystemModuleConfig|SceneComponent|BodySetup)$/;
    const other = [...new Set(pkg.exports.map((e) => src.className(e) ?? 'Blueprint').filter((c) => !skip.test(c)))];
    if (fol.distant) throw new Error(`В ячейке только дальние деревья-билборды (${fol.distant}): они разворачиваются к камере в материале игры. Деревья этого места — в ячейке BakedFoliageGridNonDistantTrees с теми же координатами`);
    throw new Error(`В ячейке нет статичных мешей${other.length ? ` (есть: ${other.slice(0, 6).join(', ')})` : ' — она пустая'}`);
  }
  const info = [
    `Ячейка: ${pkg.name.split('/').pop()}`,
    ...(area?.cells.length ? [`Район ${Math.round((area.box[2] - area.box[0]) / 100)}×${Math.round((area.box[3] - area.box[1]) / 100)} м, ещё ячейки: ${area.cells.map((c) => c.pkg.name.split('/').pop()).join(', ')}`] : []),
    `Компонентов с мешами: ${components}, размещений: ${instances}, разных мешей: ${distinct.size}, треугольников: ${Math.round(B.tris)}`,
  ];
  if (fol.distant) info.push(`Дальние деревья-билборды не показаны: ${fol.distant}`);
  if (fol.instances) info.push(`Запечённая растительность: ${fol.instances} экземпляров (${fol.summary.join('; ')})${fol.skipped.length ? `; ${fol.skipped.join('; ')}` : ''}`);
  if (terrain) info.push(`Ландшафт: компонентов ${terrain}${terrainCells ? ` из ячеек сетки ландшафта (${terrainCells}), ${area ? 'по району' : 'вокруг содержимого'}` : ''}${opts.terrainColor ? '' : ', без карты цвета'}`);
  if (noMesh) info.push(`Компонентов без меша в уровне (меш задан в Blueprint): ${noMesh}`);
  if (badInstances) info.push(`Компонентов с нераспознанными экземплярами: ${badInstances}`);
  if (unreadable) info.push(`Нечитаемых компонентов: ${unreadable}`);
  if (missing) info.push(`Не загружено мешей: ${missing} (${firstError ?? firstMissing})`);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: true, cameraYaw: 0, info };
}
