// Levels of UE5 games (.umap; S.T.A.L.K.E.R. 2: World Partition cells). Static mesh components are placed by their
// transform chain (RelativeLocation / RelativeRotation / RelativeScale3D up the AttachParent links); instanced static mesh
// components add their per-instance transforms. Everything is merged by material through the core LevelBuilder.
import { boundsOf } from '@gmvjs/core/geometry';
import { half } from '@gmvjs/core/binary';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { Mesh, Model } from '@gmvjs/core/types';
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
  components(pkg: ZenPackage): Array<{ index: number; name: string; cls: string; props: Props; r: Reader } | { index: number; name: string; cls: string; error: string }>;
  className(e: ZenPackage['exports'][number]): string | null;
  refTarget(pkg: ZenPackage, ref: ObjRef | null | undefined): { package: string; hash?: bigint } | null;
  meshParts(name: string, hash: bigint | undefined, overrides: Array<string | null>): Promise<Mesh[] | null>;
}

const MESH_CLASS = /StaticMeshComponent$/;
const vec = (v: Value | undefined, d: number[]): number[] => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? (v as number[]) : d);

export async function loadMap(src: MapSource, pkg: ZenPackage): Promise<Model> {
  const comps = src.components(pkg);
  const byIndex = new Map(comps.map((c) => [c.index, c]));
  const world = new Map<number, Mat>();
  const worldOf = (i: number, depth = 0): Mat => {
    const hit = world.get(i);
    if (hit) return hit;
    const c = byIndex.get(i);
    if (!c || 'error' in c || depth > 64) return IDENTITY;
    const p = c.props;
    const local = transform(vec(p.RelativeLocation, [0, 0, 0]), vec(p.RelativeRotation, [0, 0, 0]), vec(p.RelativeScale3D, [1, 1, 1]));
    const parent = p.AttachParent as ObjRef | undefined;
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
  // placements grouped by mesh + material overrides
  const groups = new Map<string, { mesh: { package: string; hash?: bigint }; overrides: Array<string | null>; place: Array<{ M: Mat; name: string; layer: string }> }>();
  let noMesh = 0, badInstances = 0, unreadable = 0, components = 0, instances = 0;
  for (const c of comps) {
    if (!MESH_CLASS.test(c.cls)) continue;
    if ('error' in c) { unreadable++; continue; }
    const mesh = src.refTarget(pkg, c.props.StaticMesh as ObjRef);
    if (!mesh) { noMesh++; continue; }
    if (c.props.bVisible === false || c.props.bHiddenInGame === true) continue;
    const overrides = ((c.props.OverrideMaterials as ObjRef[] | undefined) ?? []).map((o) => src.refTarget(pkg, o)?.package ?? null);
    const key = `${mesh.package}|${overrides.join(',')}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { mesh, overrides, place: [] }));
    const W = worldOf(c.index);
    components++;
    if (/Instanced/.test(c.cls)) {
      const list = readPackedInstances(c.r, Number(c.props.NumCustomDataFloats ?? 0));
      if (!list) { badInstances++; continue; }
      for (const I of list) g.place.push({ M: mul(mul(I, W), MIRROR_Y), name: c.name, layer: c.cls });
      instances += list.length;
    } else {
      g.place.push({ M: mul(W, MIRROR_Y), name: c.name, layer: c.cls });
      instances++;
    }
  }
  const B = new LevelBuilder();
  let missing = 0;
  const list = [...groups.values()].filter((g) => g.place.length);
  const loaded: Array<{ g: (typeof list)[number]; parts: Mesh[] | null }> = [];
  let next = 0, firstError: string | undefined, firstMissing: string | undefined;
  // a few packages at a time: a cell references hundreds of meshes
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < list.length) { const g = list[next++]!; loaded.push({ g, parts: await src.meshParts(g.mesh.package, g.mesh.hash, g.overrides).catch((e: Error) => { firstError ??= `${g.mesh.package}: ${e.message}`; return null; }) }); }
  }));
  loaded.sort((a, b) => list.indexOf(a.g) - list.indexOf(b.g));
  for (const { g, parts } of loaded) {
    if (!parts?.length) { missing++; firstMissing ??= g.mesh.package; continue; }
    const pi = B.proto(g.mesh.package.split('/').pop()!, parts, 'ue5', (p) => p.name);
    for (const pl of g.place) B.place(pi, parts, pl.M, pl.name, pl.layer);
  }
  const meshes = B.build();
  if (!meshes.length) {
    const skip = /^(Level|Model|World|WorldSettings|NavigationSystemModuleConfig|SceneComponent|BodySetup)$/;
    const other = [...new Set(pkg.exports.map((e) => src.className(e) ?? 'Blueprint').filter((c) => !skip.test(c)))];
    throw new Error(`В ячейке нет статичных мешей${other.length ? ` (есть: ${other.slice(0, 6).join(', ')})` : ' — она пустая'}`);
  }
  const info = [
    `Ячейка: ${pkg.name.split('/').pop()}`,
    `Компонентов с мешами: ${components}, размещений: ${instances}, разных мешей: ${groups.size - missing}, треугольников: ${Math.round(B.tris)}`,
  ];
  if (noMesh) info.push(`Компонентов без меша в уровне (меш задан в Blueprint): ${noMesh}`);
  if (badInstances) info.push(`Компонентов с нераспознанными экземплярами: ${badInstances}`);
  if (unreadable) info.push(`Нечитаемых компонентов: ${unreadable}`);
  if (missing) info.push(`Не загружено мешей: ${missing} (${firstError ?? firstMissing})`);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: true, cameraYaw: 0, info };
}
