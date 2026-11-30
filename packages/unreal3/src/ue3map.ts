// Unreal Engine 3 maps (.ut3): every StaticMeshComponent and SkeletalMeshComponent (bind pose) of the level's actors (StaticMeshActor, InterpActor, KActor…)
// placed by the actor transform (Location, Rotation, DrawScale, DrawScale3D) times the component transform
// (Translation, Rotation, Scale, Scale3D). Cooked maps are seek-free: the meshes, materials and textures they use
// are exports of the map package itself; imports are looked up among the opened packages.
import { boundsOf, computeNormals } from '@gmvjs/core/geometry';
import { readRange } from '@gmvjs/core/archives/common';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { Mesh, Model, VFile } from '@gmvjs/core/types';
import { materialImage3, resetMaterialCache3, staticMeshParts3 } from './ue3mesh';

/** Texture size limit on maps: a level has hundreds of textures (a Downpour chapter — over a thousand). */
const MAP_TEX = 512;
import { skeletalStatic3 } from './ue3skel';
import { objectBody, propNum3, propObj3, UPackage3, type Export3, type Prop3 } from './ue3pkg';
import { objArray3, opened3, resolve3, structArray3 } from './ue3tex';
import { mul, S, toViewer, ueMatrix, vec3 } from './ue3xf';



/** Camera bounds: the mesh bounds clipped to the bulk of the placements (sky domes and backdrops are scaled up to kilometres). */
function levelBounds(B: LevelBuilder, all: { min: number[]; max: number[] }): { min: number[]; max: number[] } {
  const P = B.scene.placements;
  if (P.length < 20) return all;
  const min = [0, 0, 0], max = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const v = P.map((p) => p.pose[12 + k]!).sort((a, b) => a - b), lo = v[Math.floor(v.length * 0.02)]!, hi = v[Math.ceil(v.length * 0.98) - 1]!, pad = (hi - lo) * 0.1 + 5;
    min[k] = Math.max(all.min[k]!, lo - pad); max[k] = Math.min(all.max[k]!, hi + pad);
  }
  return { min, max };
}

/**
 * Terrain: after the properties — Heights [u16; NumVerticesX·NumVerticesY] (z = (h − 32768)/128 in local units),
 * InfoData [u8] (bit 0: the quad is invisible, bit 1: flipped diagonal), AlphaMaps [[u8]] (per-vertex layer weights).
 * Layers [{Setup → TerrainLayerSetup.Materials[{Material → TerrainMaterial.Material}], AlphaMapIndex}]: the first is the base,
 * the others are overlays with per-vertex opacity (as UE2 terrain layers).
 */
async function terrain3(pkg: UPackage3, e: Export3, info: string[]): Promise<Mesh[]> {
  const r = await pkg.reader(e), props = objectBody(r, e);
  const W = propNum3(props, 'NumVerticesX'), H = propNum3(props, 'NumVerticesY'), nv = W * H;
  if (W < 2 || H < 2 || r.i32() !== nv) throw new Error(`размер ${W}×${H} не совпадает с картой высот`);
  const hv = r.bytes(nv * 2), hd = new DataView(hv.buffer, hv.byteOffset, hv.byteLength);
  const infoData = r.i32() === nv ? r.bytes(nv) : null;
  const alphaMaps: Uint8Array[] = [];
  if (infoData) { const n = r.i32(); for (let k = 0; k < n && k < 64; k++) alphaMaps.push(r.bytes(r.i32())); }
  // the Terrain class default scale is 256 (one quad = 256 uu)
  const ds = propNum3(props, 'DrawScale', 1) || 1, d3 = vec3(props, 'DrawScale3D', [256, 256, 256]);
  const M = toViewer(ueMatrix(vec3(props, 'Location', [0, 0, 0]), vec3(props, 'Rotation', [0, 0, 0]), [d3[0]! * ds, d3[1]! * ds, d3[2]! * ds]));
  const pos = new Float32Array(nv * 3);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = j * W + i, x = i * S, y = -j * S, z = ((hd.getUint16(v * 2, pkg.le) - 32768) / 128) * S; // local → viewer axes (Y mirrored, metres), then the actor matrix
    pos[v * 3] = x * M[0]! + y * M[4]! + z * M[8]! + M[12]!; pos[v * 3 + 1] = x * M[1]! + y * M[5]! + z * M[9]! + M[13]!; pos[v * 3 + 2] = x * M[2]! + y * M[6]! + z * M[10]! + M[14]!;
  }
  const idx: number[] = [];
  for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) {
    const v = j * W + i, f = infoData?.[v] ?? 0;
    if (f & 1) continue;
    if (f & 2) idx.push(v, v + W + 1, v + 1, v, v + W, v + W + 1);
    else idx.push(v, v + W, v + 1, v + 1, v + W, v + W + 1);
  }
  const nor = computeNormals(pos, idx), meshes: Mesh[] = [];
  const layers = structArray3(pkg, props.get('Layers'));
  for (let k = 0; k < layers.length; k++) {
    const L = layers[k]!;
    if (L.get('Hidden')?.value === true) continue;
    const ai = propNum3(L, 'AlphaMapIndex', -1), am = ai >= 0 ? alphaMaps[ai] : undefined;
    let alpha: Float32Array | null = null;
    if (meshes.length && am && am.length >= nv) { alpha = new Float32Array(nv); for (let v = 0; v < nv; v++) alpha[v] = am[v]! / 255; }
    if (meshes.length && !alpha) continue;
    // TerrainLayerSetup → its first filtered material → TerrainMaterial (mapping scale) → Material
    let matRef = 0, scale = 0.25, setupPkg = pkg;
    const setup = resolve3(pkg, propObj3(L, 'Setup'));
    if (setup) {
      const sp = objectBody(await setup.pkg.reader(setup.exp), setup.exp), fm = structArray3(setup.pkg, sp.get('Materials'))[0];
      const tm = fm ? resolve3(setup.pkg, propObj3(fm, 'Material')) : null;
      if (tm) {
        const tp = objectBody(await tm.pkg.reader(tm.exp), tm.exp), raw = tp.get('LocalToMapping')?.raw;
        if (raw && raw.length >= 64) { const f = new DataView(raw.buffer, raw.byteOffset, 64); scale = Math.abs(f.getFloat32(4, tm.pkg.le)) || Math.abs(f.getFloat32(0, tm.pkg.le)) || 0.25; }
        matRef = propObj3(tp, 'Material'); setupPkg = tm.pkg;
      }
    }
    const mat = await materialImage3(setupPkg, matRef, MAP_TEX);
    let tri = idx;
    if (alpha) { tri = []; for (let q = 0; q < idx.length; q += 3) if (alpha[idx[q]!]! > 0.02 || alpha[idx[q + 1]!]! > 0.02 || alpha[idx[q + 2]!]! > 0.02) tri.push(idx[q]!, idx[q + 1]!, idx[q + 2]!); }
    if (!tri.length) continue;
    const uv = new Float32Array(nv * 2);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { uv[(j * W + i) * 2] = i * scale; uv[(j * W + i) * 2 + 1] = j * scale; }
    const lname = String(L.get('Name')?.value || '') || (mat.name.split('.').pop() ?? '');
    meshes.push({
      name: `Ландшафт · ${meshes.length ? 'слой ' + meshes.length : 'основа'} · ${lname || '—'}`, texture: mat.image?.name ?? mat.name, vertexCount: nv, pos, nor, uv, bone: new Float32Array(0), weight: new Float32Array(0),
      indices: Uint32Array.from(tri), skinned: false, ...(mat.image ? { image: mat.image } : { color: [0.4, 0.45, 0.3] }), ...(alpha ? { vertexAlpha: alpha } : {}),
    } as Mesh);
  }
  if (!meshes.length) meshes.push({ name: 'Ландшафт', texture: '', vertexCount: nv, pos, nor, uv: new Float32Array(nv * 2), bone: new Float32Array(0), weight: new Float32Array(0), indices: Uint32Array.from(idx), skinned: false, color: [0.4, 0.45, 0.3] } as Mesh);
  info.push(`Ландшафт ${e.name}: ${W - 1}×${H - 1} клеток по ${(d3[0]! * ds).toFixed(0)} uu (${(((W - 1) * d3[0]! * ds) / 100).toFixed(0)} м), слоёв ${meshes.length}`);
  return meshes;
}

/**
 * The level's BSP (Model of the PersistentLevel): Bounds (28 bytes), Vectors, Points, Nodes (bulk arrays: element size, count, data;
 * a node is 64 bytes: Plane, iVertPool, iSurf, iVertexIndex, component indices, iBack/iFront/iPlane, iCollisionBound, iZone[2],
 * NumVertices, NodeFlags, iLeaf[2]), Surfs (TTransArray: owner, count; 56 bytes each: Material, PolyFlags, pBase, vNormal,
 * vTextureU, vTextureV, iBrushPoly, Actor, Plane, ShadowMapScale, LightingChannels; Silent Hill: Downpour (756) — 60 bytes, one more i32), Verts (bulk: pVertex, iSide, lightmap UVs).
 * Texture coordinates: ((P − Points[pBase]) · Vectors[vTextureU]) / 128, as in UE3 rendering.
 */
async function levelBsp3(pkg: UPackage3, info: string[], missing: Set<string>): Promise<Mesh[]> {
  let best: Export3 | null = null;
  for (const e of pkg.exports) if (e.className === 'Model' && pkg.objClass(e.outer) === 'Level' && (!best || e.size > best.size)) best = e;
  if (!best) return [];
  const r = await pkg.reader(best);
  objectBody(r, best);
  r.skip(28);
  const bulk = (min: number): { es: number; n: number; d: DataView } => {
    const es = r.i32(), n = r.i32();
    if (es < min || n < 0) throw new Error(`BSP: неожиданный размер элемента ${es}`);
    const b = r.bytes(es * n);
    return { es, n, d: new DataView(b.buffer, b.byteOffset, b.byteLength) };
  };
  const V = bulk(12), P = bulk(12), N = bulk(64);
  r.i32(); // owner
  const ns = r.i32(), surfs: Array<{ mat: number; flags: number; base: number; u: number; v: number }> = [];
  for (let k = 0; k < ns; k++) { const mat = r.i32(), flags = r.u32(), base = r.i32(); r.i32(); const u = r.i32(), v = r.i32(); r.skip(4 + 4 + 16 + 4 + 4 + (pkg.ver >= 700 ? 4 : 0)); surfs.push({ mat, flags, base, u, v }); }
  const VT = bulk(4);
  const le = pkg.le, vec = (A: { d: DataView; es: number; n: number }, i: number) => (i >= 0 && i < A.n ? [A.d.getFloat32(i * A.es, le), A.d.getFloat32(i * A.es + 4, le), A.d.getFloat32(i * A.es + 8, le)] : [0, 0, 0]);
  const groups = new Map<number, { pos: number[]; uv: number[]; idx: number[]; flags: number }>();
  let polys = 0;
  for (let i = 0; i < N.n; i++) {
    const o = i * N.es, nv = N.d.getUint8(o + 54), pool = N.d.getInt32(o + 16, le), s = surfs[N.d.getInt32(o + 20, le)];
    if (nv < 3 || !s || s.flags & (0x1 | 0x4000000)) continue;
    let g = groups.get(s.mat);
    if (!g) groups.set(s.mat, (g = { pos: [], uv: [], idx: [], flags: s.flags }));
    const b = vec(P, s.base), tu = vec(V, s.u), tv = vec(V, s.v), first = g.pos.length / 3;
    let ok = 0;
    for (let k = 0; k < nv; k++) {
      const vi = pool + k;
      if (vi >= VT.n) break;
      const p = vec(P, VT.d.getInt32(vi * VT.es, le)), dx = p[0]! - b[0]!, dy = p[1]! - b[1]!, dz = p[2]! - b[2]!;
      g.pos.push(p[0]! * S, -p[1]! * S, p[2]! * S);
      g.uv.push((dx * tu[0]! + dy * tu[1]! + dz * tu[2]!) / 128, (dx * tv[0]! + dy * tv[1]! + dz * tv[2]!) / 128);
      ok++;
    }
    // Y is mirrored: the fan order is reversed to keep the faces facing out
    for (let k = 1; k + 1 < ok; k++) g.idx.push(first, first + k + 1, first + k);
    polys++;
  }
  const meshes: Mesh[] = [];
  for (const [ref, g] of groups) {
    // Engine.RemoveSurfaceMaterial marks faces that are not drawn (hidden sides of brushes)
    if (/(^|\.)RemoveSurfaceMaterial$/.test(pkg.objPath(ref))) continue;
    const mat = await materialImage3(pkg, ref, MAP_TEX);
    if (mat.error) missing.add(mat.name);
    const n = g.pos.length / 3, pos = Float32Array.from(g.pos);
    meshes.push({
      name: `BSP · ${(mat.name || 'без материала').split('.').pop()}`, texture: mat.image?.name ?? mat.name, vertexCount: n, pos, nor: computeNormals(pos, g.idx), uv: Float32Array.from(g.uv),
      bone: new Float32Array(0), weight: new Float32Array(0), indices: n > 65535 ? Uint32Array.from(g.idx) : Uint16Array.from(g.idx), skinned: false,
      ...(mat.image ? { image: mat.image } : { color: [0.6, 0.6, 0.62] }),
      ...(mat.blend === 'BLEND_Masked' ? { alphaTest: true } : mat.blend && mat.blend !== 'BLEND_Opaque' ? { defaultHidden: true } : {}),
    } as Mesh);
  }
  info.push(`BSP уровня: полигонов ${polys}, материалов ${groups.size}`);
  return meshes;
}

async function openMap(main: VFile): Promise<UPackage3> {
  if (main instanceof Blob) { const b = main as Blob; return UPackage3.open((s, e) => readRange(b, s, e), b.size, main.name); }
  return UPackage3.fromBytes(new Uint8Array(await main.arrayBuffer()), main.name);
}

let lastMap: { key: string; pkg: UPackage3 } | null = null;

/** Properties of an object merged with its archetype chain (own values win); pkgOf: the package an object reference belongs to. */
interface Chain3 { props: Map<string, Prop3>; own: Map<string, Prop3>; pkgOf: Map<string, UPackage3> }

async function chainOf(pkg: UPackage3, e: Export3): Promise<Chain3 | null> {
  let own: Map<string, Prop3>;
  try { own = objectBody(await pkg.reader(e), e); } catch { return null; }
  const props = new Map(own), pkgOf = new Map<string, UPackage3>([...own.keys()].map((k) => [k, pkg]));
  let cur: { pkg: UPackage3; exp: Export3 } = { pkg, exp: e };
  for (let depth = 0; depth < 6 && cur.exp.archetype; depth++) {
    const hit = resolve3(cur.pkg, cur.exp.archetype);
    if (!hit || hit.exp === cur.exp) break;
    try {
      const ap = objectBody(await hit.pkg.reader(hit.exp), hit.exp);
      for (const [k, v] of ap) if (!props.has(k)) { props.set(k, v); pkgOf.set(k, hit.pkg); }
    } catch { break; }
    cur = hit;
  }
  return { props, own, pkgOf };
}

/**
 * StaticMeshCollectionActor (cooked levels merge static mesh actors into collections): after the properties, one
 * LocalToWorld matrix (16 floats, rows = axes and origin, UE units) per entry of StaticMeshComponents.
 */
async function collectionMatrices3(pkg: UPackage3, e: Export3, out: Map<number, number[]>): Promise<void> {
  const r = await pkg.reader(e), props = objectBody(r, e), comps = objArray3(pkg, props.get('StaticMeshComponents'));
  for (const c of comps) {
    if (r.pos + 64 > r.u8.length) break;
    const M: number[] = [];
    for (let k = 0; k < 16; k++) M.push(r.f32());
    if (c > 0) out.set(c, M);
  }
}

/** Shared state of a map being assembled (one level, or a persistent level with its streaming levels). */
interface MapCtx3 {
  B: LevelBuilder; protos: Map<string, { pi: number; parts: Mesh[] } | null>; missing: Set<string>; matErr: Set<string>; ground: Mesh[]; bsp: Mesh[]; info: string[];
  placed: number; comps: number; failed: number; skelPlaced: number; fromArch: number;
}

const newCtx = (info: string[]): MapCtx3 => (resetMaterialCache3(), { B: new LevelBuilder(), protos: new Map(), missing: new Set(), matErr: new Set(), ground: [], bsp: [], info, placed: 0, comps: 0, failed: 0, skelPlaced: 0, fromArch: 0 });

/** Everything of one level package: terrain, mesh components of the level's actors (and of static mesh collections), the BSP. */
async function addLevel3(pkg: UPackage3, x: MapCtx3, group = ''): Promise<void> {
  const { B, protos, missing, matErr } = x;
  const actorProps = new Map<number, Chain3 | null>(), collected = new Map<number, number[]>();
  for (const e of pkg.exports) {
    if (e.className === 'StaticMeshCollectionActor' && !e.name.startsWith('Default__') && pkg.objClass(e.outer) === 'Level') {
      try { await collectionMatrices3(pkg, e, collected); } catch { x.failed++; }
    }
  }
  for (let i = 0; i < pkg.exports.length; i++) {
    const e = pkg.exports[i]!;
    if (e.className === 'Terrain' && pkg.objClass(e.outer) === 'Level') {
      try { x.ground.push(...(await terrain3(pkg, e, x.info))); } catch (er) { x.info.push(`Ландшафт ${e.name}: ошибка — ${(er as Error).message}`); }
      continue;
    }
    const skel = e.className === 'SkeletalMeshComponent';
    if ((!skel && e.className !== 'StaticMeshComponent') || e.name.startsWith('Default__') || e.flagsHi & 0x4) continue;
    // the owner actor must be in a level (not a class default or an archetype)
    const owner = pkg.exports[e.outer - 1];
    if (!owner || owner.name.startsWith('Default__') || pkg.objClass(owner.outer) !== 'Level') continue;
    const inCollection = collected.get(i + 1);
    x.comps++;
    // properties the instance does not override come from its archetype (copied into the cooked map: Default__UTOnslaughtPowernode_Content.…)
    const cp = await chainOf(pkg, e);
    if (!cp) { x.failed++; continue; }
    let ap: Chain3 | null | undefined = null;
    if (!inCollection) {
      ap = actorProps.get(e.outer);
      if (ap === undefined) { ap = await chainOf(pkg, owner); actorProps.set(e.outer, ap); }
      if (!ap) { x.failed++; continue; }
      if (ap.props.get('bHidden')?.value === true) continue;
    }
    if (cp.props.get('HiddenGame')?.value === true) continue;
    const meshKey = skel ? 'SkeletalMesh' : 'StaticMesh', smRef = propObj3(cp.props, meshKey), smPkg = cp.pkgOf.get(meshKey) ?? pkg;
    if (!smRef) continue;
    const mats = cp.props.has('Materials') ? objArray3(cp.pkgOf.get('Materials') ?? pkg, cp.props.get('Materials')) : [];
    const matPkg = cp.pkgOf.get('Materials') ?? pkg;
    const matKey = mats.map((m) => (m ? matPkg.objPath(m) : '')).join(',');
    const key = `${smPkg.objPath(smRef)}|${matKey}`;
    let pr = protos.get(key);
    if (pr === undefined) {
      pr = null;
      const hit = resolve3(smPkg, smRef);
      if (hit && hit.exp.className === meshKey) {
        try {
          const sm = skel ? await skeletalStatic3(hit.pkg, hit.exp, MAP_TEX) : await staticMeshParts3(hit.pkg, hit.exp, mats.length ? mats.map((m) => (hit.pkg === matPkg ? m : 0)) : undefined, MAP_TEX);
          for (const m of sm.missing) matErr.add(m);
          if (sm.meshes.length) pr = { pi: B.proto(key, sm.meshes, skel ? 'skm' : 'sm', (p) => `объекты · ${(p.texture || p.name).split('.').pop()}`), parts: sm.meshes };
        } catch { missing.add(smPkg.objPath(smRef)); }
      } else if (!/^EditorMeshes\./i.test(smPkg.objPath(smRef))) missing.add(smPkg.objPath(smRef));
      protos.set(key, pr);
    }
    if (!pr) continue;
    let M: number[];
    if (inCollection) M = inCollection;
    else {
      const A0 = ap!.props, C0 = cp.props;
      const ds = propNum3(A0, 'DrawScale', 1) || 1, d3 = vec3(A0, 'DrawScale3D', [1, 1, 1]);
      const A = ueMatrix(vec3(A0, 'Location', [0, 0, 0]), vec3(A0, 'Rotation', [0, 0, 0]), [d3[0]! * ds, d3[1]! * ds, d3[2]! * ds]);
      const cs = propNum3(C0, 'Scale', 1) || 1, c3 = vec3(C0, 'Scale3D', [1, 1, 1]);
      M = mul(A, ueMatrix(vec3(C0, 'Translation', [0, 0, 0]), vec3(C0, 'Rotation', [0, 0, 0]), [c3[0]! * cs, c3[1]! * cs, c3[2]! * cs]));
    }
    B.place(pr.pi, pr.parts, toViewer(M), owner.name, group || (smPkg.objPath(smRef).split('.')[0] ?? meshKey));
    x.placed++;
    if (skel) x.skelPlaced++;
    if (!propObj3(cp.own, meshKey)) x.fromArch++;
  }
  try { x.bsp.push(...(await levelBsp3(pkg, x.info, matErr))); } catch (er) { x.info.push(`BSP уровня${group ? ` ${group}` : ''}: ошибка — ${(er as Error).message}`); }
}

function finishMap(x: MapCtx3, title: string): Model {
  const { B, protos, missing, matErr, info } = x;
  info.push(`Объектов с мешами: ${x.placed} из ${x.comps}${x.failed ? ` (не прочитано ${x.failed})` : ''}, разных мешей ${[...protos.values()].filter(Boolean).length}${x.skelPlaced ? `; SkeletalMesh в позе привязки: ${x.skelPlaced}` : ''}${x.fromArch ? `; меш из архетипа: ${x.fromArch}` : ''}`);
  if (missing.size) info.push(`Не найдено мешей: ${missing.size} (${[...missing].slice(0, 5).join(', ')}${missing.size > 5 ? '…' : ''}) — откройте «Папку игры»`);
  if (matErr.size) info.push(`Материалы без текстуры: ${matErr.size}`);
  const meshes = [...B.build(), ...x.ground, ...x.bsp];
  if (!meshes.length) throw new Error(`${title}: на карте нет ни BSP, ни ландшафта, ни объектов StaticMesh`);
  info.push(`Треугольников: ${Math.round(meshes.reduce((a, m) => a + m.indices.length / 3, 0)).toLocaleString('ru')}`);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: levelBounds(B, boundsOf(meshes)), flipZ: false, defaultZUp: true, cameraYaw: 0, info };
}

export async function loadUe3Map(main: VFile): Promise<Model> {
  const pkg = await openMap(main);
  // the map is registered for import lookups; the previous map is dropped (a cooked map holds hundreds of MB of decompressed chunks)
  if (lastMap && opened3.get(lastMap.key) === lastMap.pkg) opened3.delete(lastMap.key);
  lastMap = { key: main.name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').toLowerCase(), pkg };
  opened3.set(lastMap.key, pkg);
  const x = newCtx([`Карта Unreal Engine 3: ${main.name} (пакет v${pkg.ver}/${pkg.lic})`]);
  await addLevel3(pkg, x);
  return finishMap(x, main.name);
}

/** Names of the streaming levels of a persistent level (LevelStreaming*.PackageName), in package order. */
export async function streamingLevels3(pkg: UPackage3): Promise<string[]> {
  const out: string[] = [];
  for (const e of pkg.exports) {
    if (!/^LevelStreaming/.test(e.className) || e.name.startsWith('Default__')) continue;
    try { const n = String(objectBody(await pkg.reader(e), e).get('PackageName')?.value ?? ''); if (n && n !== 'None' && !out.includes(n)) out.push(n); } catch { /* skip */ }
  }
  return out;
}

/**
 * A level of an open package (archive entry .ue3lvl): the level alone, or with all its streaming levels (a chapter of
 * Silent Hill: Downpour — 00_pe_prison.xxx streams 01_prn_cells, 02_prn_mainhall…), looked up among the open packages.
 */
export async function loadUe3Level(main: VFile): Promise<Model> {
  const { ue3PackageOf } = await import('./ue3archive');
  const pkg = ue3PackageOf(main.archive);
  if (!pkg) throw new Error('Уровень Unreal Engine 3 открывается из пакета: откройте пакет, образ или «Папку игры»');
  const { streaming } = JSON.parse(new TextDecoder().decode(new Uint8Array(await main.arrayBuffer()))) as { streaming?: boolean };
  const name = (main.archive?.name ?? main.name).replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  const x = newCtx([`Уровень Unreal Engine 3: ${name} (пакет v${pkg.ver}${pkg.le ? '' : ', Xbox 360'})`]);
  await addLevel3(pkg, x, streaming ? name : '');
  if (streaming) {
    const names = await streamingLevels3(pkg), absent: string[] = [];
    let n = 0;
    for (const sub of names) {
      const sp = opened3.get(sub.toLowerCase());
      if (!sp) { absent.push(sub); continue; }
      await addLevel3(sp, x, sub);
      sp.releaseCache();
      n++;
    }
    x.info.splice(1, 0, `Подуровней: ${n} из ${names.length}${absent.length ? ` (не открыты: ${absent.slice(0, 5).join(', ')}${absent.length > 5 ? '…' : ''})` : ''}`);
  }
  return finishMap(x, name);
}
