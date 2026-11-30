// Unreal Engine 2 meshes from packages (Lineage II): StaticMesh (.usx) and SkeletalMesh (.ukx) with MeshAnimation animations.
// UE space is left-handed, Z up, centimetres: the viewer mirrors Y (x, −y, z), ×0.01 = metres. One mirroring
// makes the original triangle vertex order correct (front faces are counter-clockwise).
import { boundsOf, computeNormals, skinnedBounds } from '@gmvjs/core/geometry';
import { compose, mulCol, quatMat, rigidInv } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { DecodedImage, Mesh, Model, NodeChannel, NodeMotion, VFile } from '@gmvjs/core/types';
import type { LoadContext } from '@gmvjs/core/plugin';
import { decodeLeadTexture, leadMaterialTextures, leadObjectData, leadTexture, parseLeadMesh, parseLeadSkeleton } from './lead';
import { findMaterialByName, findMaterialMatching, openedPackages, resolveObj, ue2PackageOf } from './ue2archive';
import { propObj, readProps, UReader, type UExport, type UPackage, type UProp } from './ue2pkg';
import { decodeUeTexture, resolveMaterial } from './ue2tex';

const S = 0.01;

/** An array of structs in an array property: each element has its own property list up to "None". */
export function structArray(pkg: UPackage, p: UProp | undefined): Array<Map<string, UProp>> {
  const v = p?.value as { array?: Uint8Array } | undefined;
  if (!v?.array) return [];
  const r = new UReader(v.array, pkg.ver, pkg.lic), n = r.idx(), out: Array<Map<string, UProp>> = [];
  for (let i = 0; i < n && r.pos < r.u8.length; i++) out.push(readProps(pkg, r));
  return out;
}
/**
 * Material references of StaticMesh.Materials: tagged structs (UT2004, Lineage II), or written natively as
 * (u8 EnableCollision, object) pairs (Unreal II).
 */
export function materialRefs(pkg: UPackage, p: UProp | undefined): number[] {
  try { return structArray(pkg, p).map((m) => propObj(m, 'Material')); } catch { /* native */ }
  const v = p?.value as { array?: Uint8Array } | undefined;
  if (!v?.array) return [];
  try { const r = new UReader(v.array, pkg.ver, pkg.lic); return r.arr((x) => { x.u8v(); return x.idx(); }, 4096); } catch { return []; }
}

/** An array of object references in an array property. */
function objArray(pkg: UPackage, p: UProp | undefined): number[] {
  const v = p?.value as { array?: Uint8Array } | undefined;
  if (!v?.array) return [];
  const r = new UReader(v.array, pkg.ver, pkg.lic);
  return r.arr((x) => x.idx(), 4096);
}
/** A lazy array: the end offset (skipped) and a regular TArray. */
const lazy = <T>(r: UReader, fn: (r: UReader) => T, max?: number): T[] => { r.i32(); return r.arr(fn, max); };
const skip = (r: UReader, n: number) => { r.need(n); r.pos += n; };

// ---------- materials ----------
interface MatInfo { name: string; image?: DecodedImage; alpha: 'none' | 'test' | 'blend'; twoSided: boolean; error?: string }
const texCache = new WeakMap<UPackage, Map<number, Promise<DecodedImage>>>();

export async function material(pkg: UPackage, ref: number): Promise<MatInfo> {
  const name = ref ? pkg.objPath(ref) : '';
  if (!ref) return { name: '', alpha: 'none', twoSided: false };
  try {
    const t = await resolveMaterial(pkg, ref, resolveObj);
    if (!t) return { name, alpha: 'none', twoSided: false, error: (await resolveObj(pkg, ref)) ? 'нет базовой текстуры' : `пакет «${pkg.objPath(ref).split('.')[0]}» не открыт` };
    let m = texCache.get(t.pkg);
    if (!m) texCache.set(t.pkg, (m = new Map()));
    const key = t.pkg.exports.indexOf(t.exp);
    let img = m.get(key);
    if (!img) m.set(key, (img = decodeUeTexture(t.pkg, t.exp, resolveObj).then((x) => ({ ...x, name: t.exp.name }))));
    return { name, image: await img, alpha: t.alpha, twoSided: t.twoSided };
  } catch (e) { return { name, alpha: 'none', twoSided: false, error: (e as Error).message }; }
}

export function makeMesh(name: string, mat: MatInfo, P: number[], N: number[], U: number[], I: number[], B?: number[], W?: number[]): Mesh {
  const nv = P.length / 3;
  return {
    name, texture: mat.name, vertexCount: nv, pos: Float32Array.from(P), nor: Float32Array.from(N), uv: Float32Array.from(U),
    bone: B ? Float32Array.from(B) : new Float32Array(nv * 4), weight: W ? Float32Array.from(W) : new Float32Array(nv * 4).map((_, k) => (k % 4 === 0 ? 1 : 0)),
    indices: nv > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), skinned: !!B,
    ...(mat.image ? { image: mat.image } : {}), ...(mat.alpha !== 'none' ? { alphaTest: true } : {}),
  } as Mesh;
}

export async function exportOf(main: VFile): Promise<{ pkg: UPackage; exp: UExport; r: UReader }> {
  const pkg = ue2PackageOf(main.archive);
  if (!pkg) throw new Error('Меш Unreal Engine 2 открывается из пакета (.usx/.ukx): откройте пакет или «Папку игры»');
  const { exp: i } = JSON.parse(new TextDecoder().decode(new Uint8Array(await main.arrayBuffer()))) as { exp: number };
  const exp = pkg.exports[i];
  if (!exp) throw new Error('Объект не найден в пакете');
  return { pkg, exp, r: await pkg.reader(exp) };
}

// ---------- StaticMesh ----------
export async function loadUe2StaticMesh(main: VFile): Promise<Model> {
  const { pkg, exp } = await exportOf(main);
  const sm = await staticMeshParts(pkg, exp);
  if (!sm.meshes.length) throw new Error(`${exp.name}: в StaticMesh нет треугольников`);
  const info = [`Unreal Engine 2 StaticMesh: ${pkg.objPath(pkg.exports.indexOf(exp) + 1)} (пакет v${pkg.ver}/${pkg.lic})`, `Секций ${sm.sections}, вершин ${sm.verts}, треугольников ${sm.tris}`];
  if (sm.missing.length) info.push(`Материалы без текстуры: ${[...new Set(sm.missing)].join('; ')}`);
  return { meshes: sm.meshes, skeleton: null, motions: [], bounds: boundsOf(sm.meshes), flipZ: false, defaultZUp: true, cameraYaw: 0, info };
}

/**
 * StaticMesh parts in our space (metres, mirrored Y), by section with materials.
 * skins: section material overrides (the actor's Skins property; references in the skinPkg package).
 */
export async function staticMeshParts(pkg: UPackage, exp: UExport, skins: number[] = [], skinPkg: UPackage = pkg): Promise<{ meshes: Mesh[]; missing: string[]; sections: number; verts: number; tris: number }> {
  if (pkg.lead) return leadStaticMesh(pkg, exp);
  const r = await pkg.reader(exp);
  const props = readProps(pkg, r);
  skip(r, 25 + 16); // BoundingBox, BoundingSphere
  if (pkg.sc || pkg.sct) return scStaticMesh(pkg, r, skins, skinPkg);
  const sections = r.arr((x) => { x.i32(); return { first: x.u16(), minV: x.u16(), maxV: x.u16(), unk: x.u16(), faces: x.u16() }; }, 4096);
  if (!pkg.vs) skip(r, 25); // BoundingBox again (not in Chaos Theory Versus)
  // Double Agent multiplayer (later editor versions): 36- or 40-byte vertices (+ tangent [and its sign]); found by the colour
  // stream that follows (a small revision, then as many colours as vertices, or none)
  let stride = 24;
  if (pkg.vs) {
    const at = r.pos, n = r.idx(), body = r.pos, fits: Array<[number, number]> = [];
    for (const st of [24, 36, 40]) {
      try {
        r.pos = body + n * st;
        const rev = r.i32(), c = r.idx();
        if (rev >= 0 && rev < 65536 && (c === n || c === 0)) fits.push([st, c]);
      } catch { /* next */ }
    }
    // a full colour stream decides; with none, the newer layout for newer packages
    const guess = pkg.ver >= 240 ? 40 : pkg.ver >= 200 ? 36 : 24;
    stride = fits.find(([, c]) => c === n && n > 0)?.[0] ?? (fits.some(([st]) => st === guess) ? guess : fits[0]?.[0] ?? 24);
    r.pos = at;
  }
  const verts = r.arr((x) => { const v = [x.f32(), x.f32(), x.f32(), x.f32(), x.f32(), x.f32()]; if (stride > 24) x.bytes(stride - 24); return v; }); r.i32();
  r.arr((x) => x.bytes(4)); r.i32(); // colors
  r.arr((x) => x.bytes(4)); r.i32(); // alpha
  const uvs = r.arr((x) => { const d = x.arr((y) => [y.f32(), y.f32()]); x.i32(); x.i32(); return d; }, 16);
  const idx = r.arr((x) => x.u16()); r.i32();
  const mats = materialRefs(pkg, props.get('Materials'));
  const meshes: Mesh[] = [], missing: string[] = [];
  const uv0 = uvs[0] ?? [];
  for (let s = 0; s < sections.length; s++) {
    const sec = sections[s]!;
    if (!sec.faces) continue;
    const mat = skins[s] ? await material(skinPkg, skins[s]!) : await material(pkg, mats[s] ?? 0);
    if (mat.error) missing.push(`${mat.name || '—'}: ${mat.error}`);
    const remap = new Map<number, number>(), P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [];
    for (let k = 0; k < sec.faces * 3; k++) {
      const v = idx[sec.first + k];
      if (v === undefined || v >= verts.length) continue;
      let o = remap.get(v);
      if (o === undefined) {
        o = P.length / 3; remap.set(v, o);
        const x = verts[v]!;
        P.push(x[0]! * S, -x[1]! * S, x[2]! * S); N.push(x[3]!, -x[4]!, x[5]!);
        const t = uv0[v] ?? [0, 0]; U.push(t[0]!, t[1]!);
      }
      I.push(o);
    }
    if (I.length) meshes.push(makeMesh(`${s} · ${mat.name ? mat.name.split('.').pop() : 'без материала'}`, mat, P, N, U, I));
  }
  return { meshes, missing, sections: sections.length, verts: verts.length, tris: idx.length / 3 | 0 };
}

/**
 * Splinter Cell StaticMesh (package version 100 — older than UModel's 112): after the bounds come the vertices
 * (position, normal, UV: 32 bytes) + revision, the index stream + revision, a second (wire) index stream + revision,
 * then the sections: i32, FirstIndex, MinVertex, MaxVertex, u16, NumFaces, i32, material (object index).
 */
/** Chaos Theory UV scale (int16 → texture repeats), see the vertex layout below. */
const CT_UV = 1024;
/** Splinter Cell: Conviction: the geometry of a StaticMesh is in the LeadMesh object "<name>_l3d" (one part per section). */
async function leadStaticMesh(pkg: UPackage, exp: UExport): Promise<{ meshes: Mesh[]; missing: string[]; sections: number; verts: number; tris: number }> {
  const want = `${exp.name.toLowerCase()}_l3d`, le = pkg.exports.find((e) => e.className === 'LeadMesh' && e.name.toLowerCase() === want);
  if (!le) throw new Error(`${exp.name}: нет объекта LeadMesh ${exp.name}_l3d`);
  const secs = parseLeadMesh(await leadObjectData(pkg, le));
  // materials: the StaticMesh's Materials (one per section) → SCX material in a texture package → its LeadMaterial
  let mats: number[] = [];
  try { const r = await pkg.reader(exp); mats = structArray(pkg, readProps(pkg, r).get('Materials')).map((m) => propObj(m, 'Material')); } catch { /* stripped */ }
  const missing: string[] = [], infos: MatInfo[] = [];
  for (let s = 0; s < secs.length; s++) infos.push(await leadMaterial(pkg, mats[secs[s]!.material] ?? mats[s] ?? 0, missing));
  const meshes: Mesh[] = [];
  let verts = 0, tris = 0;
  secs.forEach((sec, s) => {
    const n = sec.verts.length / 3, P: number[] = [], N: number[] = [], U: number[] = [];
    for (let i = 0; i < n; i++) {
      P.push(sec.verts[i * 3]! * S, -sec.verts[i * 3 + 1]! * S, sec.verts[i * 3 + 2]! * S);
      if (sec.normals) N.push(sec.normals[i * 3]!, -sec.normals[i * 3 + 1]!, sec.normals[i * 3 + 2]!);
      U.push(sec.uvs[i * 2]!, sec.uvs[i * 2 + 1]!);
    }
    const I = Array.from(sec.indices).filter((_, k, a) => k < a.length - (a.length % 3));
    if (I.some((v) => v >= n)) throw new Error(`${exp.name}: индекс вершины за пределами секции ${s}`);
    const mi = infos[s]!;
    const m = makeMesh(`${s} · ${mi.name ? mi.name.split('.').pop() : 'без материала'}`, mi, P, N.length ? N : [], U, I);
    if (!sec.normals) m.nor = computeNormals(m.pos, m.indices);
    meshes.push(m); verts += n; tris += I.length / 3;
  });
  return { meshes, missing, sections: secs.length, verts, tris };
}

/**
 * Conviction SkeletalMesh: the object holds the material list (after the properties: a count and compact references to
 * SCX_* / SCC_* materials) and the skeleton (big-endian Bone records); the geometry is in `<name>_l3d` (40-byte skinned
 * vertices with per-section bone maps). Animations come from AnimationsBundle (`leadanim.ts`).
 */
async function leadSkeletal(pkg: UPackage, exp: UExport, r: UReader, ctx?: LoadContext): Promise<Model> {
  const p = await leadSkeletalParts(pkg, exp, r);
  return leadModel(exp.name, p.meshes, p.nodes, p.info, ctx);
}

/**
 * A Conviction SkeletalMesh as meshes (bone numbers of its own skeleton) and the skeleton's nodes in our space. `swap[k]`
 * replaces the mesh's material k (NPC presets: references in the preset's package).
 */
export async function leadSkeletalParts(pkg: UPackage, exp: UExport, r: UReader, swap: Array<{ pkg: UPackage; ref: number } | undefined> = []): Promise<{ meshes: Mesh[]; nodes: SkeletonNode[]; info: string[] }> {
  const want = `${exp.name.toLowerCase()}_l3d`, le = pkg.exports.find((e) => e.className === 'LeadMesh' && e.name.toLowerCase() === want);
  if (!le) throw new Error(`${exp.name}: нет объекта LeadMesh ${exp.name}_l3d`);
  const secs = parseLeadMesh(await leadObjectData(pkg, le));
  const u8 = r.u8;
  try { readProps(pkg, r); } catch { r.pos = 0; }
  // the material list: the first count n (1–255) within 512 bytes followed by n references to *_material imports
  let mats: number[] = [];
  const isMat = (ref: number) => ref < 0 && /material$/i.test(pkg.imports[-ref - 1]?.className ?? '');
  for (let p = r.pos; p < Math.min(u8.length - 1, r.pos + 512) && !mats.length; p++) {
    const n = u8[p]!;
    if (!n || n > 255) continue;
    const x = new UReader(u8.subarray(p + 1, Math.min(u8.length, p + 1 + n * 5)), pkg.ver, pkg.lic), list: number[] = [];
    try { for (let i = 0; i < n; i++) list.push(x.idx()); } catch { continue; }
    if (list.every(isMat)) mats = list;
  }
  const bonesRaw = parseLeadSkeleton(u8);
  // bones: world matrices in our space (mirrored Y; the stored quaternions are conjugated, as in UE), local = parent⁻¹ · world,
  // offset = world⁻¹
  const F = (m: ArrayLike<number>) => { const o = Float64Array.from(m); o[1] = -o[1]!; o[4] = -o[4]!; o[6] = -o[6]!; o[9] = -o[9]!; o[13] = -o[13]!; return o; };
  const world = bonesRaw.map((b) => { const m = F(quatMat([b.q[3]!, -b.q[0]!, -b.q[1]!, -b.q[2]!], b.t)); for (const k of [12, 13, 14]) m[k] = m[k]! * S; return m; });
  const nodes: SkeletonNode[] = bonesRaw.map((b, i) => ({ name: b.name, parent: b.parent, local: b.parent >= 0 ? mulCol(rigidInv(world[b.parent]!), world[i]!) : world[i]!, offset: rigidInv(world[i]!) }));
  const missing: string[] = [], meshes: Mesh[] = [];
  let verts = 0, tris = 0;
  for (let s = 0; s < secs.length; s++) {
    const sec = secs[s]!, n = sec.verts.length / 3;
    const sw = swap[sec.material], mi = sw ? await leadMaterial(sw.pkg, sw.ref, missing) : await leadMaterial(pkg, mats[sec.material] ?? 0, missing);
    const P: number[] = [], N: number[] = [], U: number[] = [], B: number[] = [], W: number[] = [];
    for (let i = 0; i < n; i++) {
      P.push(sec.verts[i * 3]! * S, -sec.verts[i * 3 + 1]! * S, sec.verts[i * 3 + 2]! * S);
      if (sec.normals) N.push(sec.normals[i * 3]!, -sec.normals[i * 3 + 1]!, sec.normals[i * 3 + 2]!);
      U.push(sec.uvs[i * 2]!, sec.uvs[i * 2 + 1]!);
      for (let k = 0; k < 4; k++) { const b = sec.bones?.[i * 4 + k] ?? 0; B.push(b < nodes.length ? b : 0); W.push(sec.weights?.[i * 4 + k] ?? (k ? 0 : 1)); }
    }
    const I = Array.from(sec.indices).filter((_, k, a) => k < a.length - (a.length % 3));
    if (I.some((v) => v >= n)) throw new Error(`${exp.name}: индекс вершины за пределами секции ${s}`);
    const m = makeMesh(`${s} · ${mi.name ? mi.name.split('.').pop() : 'без материала'}`, mi, P, N.length ? N : [], U, I, nodes.length ? B : undefined, nodes.length ? W : undefined);
    if (!sec.normals) m.nor = computeNormals(m.pos, m.indices);
    meshes.push(m); verts += n; tris += I.length / 3;
  }
  const info = [`Splinter Cell: ${pkg.ver === 102 ? 'Blacklist' : 'Conviction'} SkeletalMesh: ${pkg.objPath(pkg.exports.indexOf(exp) + 1)} (пакет v${pkg.ver}/${pkg.lic})`, `Секций ${secs.length}, вершин ${verts}, треугольников ${tris}, костей ${nodes.length}`];
  if (missing.length) info.push(`Материалы без текстуры: ${[...new Set(missing)].join('; ')}`);
  return { meshes, nodes, info };
}

/** A Conviction character: the skeleton in the bind pose and the body clips of the opened AnimationsBundle (by the name's kind). */
export async function leadModel(name: string, meshes: Mesh[], nodes: SkeletonNode[], info: string[], ctx?: LoadContext): Promise<Model> {
  if (!nodes.length) return { meshes, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: true, cameraYaw: Math.PI / 2, info };
  const skeleton = new NodeSkeleton(nodes);
  skeleton.pose(null, 0, false);
  // animations: the clips of data/AnimationsBundle in the opened game folder, read on selection
  const motions: NodeMotion[] = [];
  // body clips only for the biped skeleton (bones 0–52: root, hips, spine, arms, legs), not for weapons and cameras
  if (ctx && nodes.length > 52 && /hips/i.test(nodes[1]!.name)) {
    const { leadClips, leadClipFor, leadClipData, leadBodyClip, leadMotion, leadUniqueClips, parseLeadClip } = await import('./leadanim');
    let clips = leadUniqueClips((await leadClips(ctx.archives)).filter((c) => leadClipFor(name, c.name)));
    // Blacklist bundles mix body clips with props' ones (no names): keep the body clips by their bone masks; the ones
    // with rotations in the other packing (type 11) are counted, not listed
    let other11 = 0;
    if (clips.some((c) => c.unpacked)) {
      const kind: string[] = [];
      for (let i = 0; i < clips.length; i += 256) kind.push(...await Promise.all(clips.slice(i, i + 256).map((c) => (c.unpacked ? leadBodyClip(c) : 'body'))));
      other11 = kind.filter((k) => k === 'body11').length;
      clips = clips.filter((_, i) => kind[i] === 'body');
    }
    for (const c of clips) motions.push({ kind: 'node', name: c.name, tps: 15, chan: new Map(), duration: 0, source: 'model',
      load: async () => ({ ...leadMotion(c.name, parseLeadClip(await leadClipData(c)), nodes, S), source: 'model' }) } as NodeMotion);
    info.push(motions.length ? `Анимаций ${motions.length} (data/AnimationsBundle)${other11 ? `; ещё ${other11} клипов с другой упаковкой поворотов (тип 11) пока не читаются` : ''}` : 'Анимации: откройте папку игры с data/AnimationsBundle');
  } else if (ctx && nodes.length > 1) {
    // props with their own skeletons (vehicles, turrets, breaking walls): scene clips that fit the skeleton
    const { leadClips, leadPropClips, leadClipData, leadMotion, leadUniqueClips, parseLeadClip } = await import('./leadanim');
    const clips = await leadPropClips(leadUniqueClips(await leadClips(ctx.archives)), name, nodes.length, nodes[0]!.name);
    for (const c of clips) motions.push({ kind: 'node', name: c.name, tps: 15, chan: new Map(), duration: 0, source: 'model',
      load: async () => ({ ...leadMotion(c.name, parseLeadClip(await leadClipData(c)), nodes, S, true), source: 'model' }) } as NodeMotion);
    if (motions.length) info.push(`Анимаций ${motions.length} (сцены и предметы из data/AnimationsBundle)`);
  }
  return { meshes, skeleton, motions, bounds: skinnedBounds(skeleton, meshes), flipZ: false, defaultZUp: true, cameraYaw: Math.PI / 2, info };
}

const leadMats = new WeakMap<UPackage, Map<number, Promise<MatInfo>>>();
/** Conviction material: the colour map of `<material>_l3d` (LeadMaterial) from the opened .ass containers. */
function leadMaterial(pkg: UPackage, ref: number, missing: string[]): Promise<MatInfo> {
  let m = leadMats.get(pkg);
  if (!m) leadMats.set(pkg, (m = new Map()));
  let p = m.get(ref);
  if (!p) {
    p = (async (): Promise<MatInfo> => {
      const name = ref ? pkg.objPath(ref) : '';
      if (!ref) return { name, alpha: 'none', twoSided: false };
      const hit = await resolveObj(pkg, ref);
      if (!hit) return { name, alpha: 'none', twoSided: false, error: `пакет «${name.split('.')[0]}» не открыт` };
      const want = `${hit.exp.name.toLowerCase()}_l3d`, lm = hit.pkg.exports.find((e) => e.className === 'LeadMaterial' && e.name.toLowerCase() === want);
      if (!lm) return { name, alpha: 'none', twoSided: false, error: 'нет LeadMaterial' };
      try {
        const t = leadMaterialTextures((await hit.pkg.reader(lm)).u8);
        let img = t.diffuse ? await leadTexture(t.diffuse) : null;
        if (!img) {
          // not in an .ass (character containers): the LeadTexture objects of the material's package, by name
          const base = hit.exp.name.toLowerCase(), names = [`${base}_d_l3d`, `${base}_l3d`, `${base}_diff_l3d`];
          const lt = names.map((n) => hit.pkg.exports.find((e) => e.className === 'LeadTexture' && e.name.toLowerCase() === n)).find(Boolean)
            ?? hit.pkg.exports.find((e) => e.className === 'LeadTexture' && e.name.toLowerCase().startsWith(base) && /_d_l3d$/.test(e.name.toLowerCase()));
          if (lt) img = await decodeLeadTexture(await leadObjectData(hit.pkg, lt)).catch(() => null);
        }
        if (!img) return { name, alpha: 'none', twoSided: false, error: 'текстуры нет в открытых .ass' };
        // hair cards cut by the colour map's alpha; glass and blend materials are translucent
        const cls = hit.exp.className, alpha = /hair/i.test(cls) ? 'test' : /glass|blend/i.test(cls) ? 'blend' : 'none';
        return { name, image: img, alpha, twoSided: alpha !== 'none' };
      } catch { return { name, alpha: 'none', twoSided: false, error: 'данных LeadMaterial нет в открытых .umd' }; }
    })();
    m.set(ref, p);
  }
  return p.then((mi) => { if (mi.error) missing.push(`${mi.name}: ${mi.error}`); return mi; });
}

async function scStaticMesh(pkg: UPackage, r: UReader, skins: number[], skinPkg: UPackage): Promise<{ meshes: Mesh[]; missing: string[]; sections: number; verts: number; tris: number }> {
  const ct = pkg.sct, nb = (b: number) => (b - 128) / 127;
  // Chaos Theory: position, UV as int16 / UV_SCALE, normal / tangent / binormal as biased bytes (28 bytes)
  const verts = ct
    ? r.arr((x) => { const p = [x.f32(), x.f32(), x.f32()], u = x.i16() / CT_UV, v = x.i16() / CT_UV, n = [nb(x.u8v()), nb(x.u8v()), nb(x.u8v())]; x.u8v(); x.bytes(8); return [...p, ...n, u, v]; })
    : r.arr((x) => [x.f32(), x.f32(), x.f32(), x.f32(), x.f32(), x.f32(), x.f32(), x.f32()]);
  r.i32();
  const idx = r.arr((x) => x.u16()); r.i32();
  r.arr((x) => x.u16()); r.i32();
  // Double Agent (single player): optional vertex colours, then sections [i32, first, min / max vertex, u16, faces, u32 flags, material]
  const da = pkg.scda;
  if (da) { if (r.i32()) { r.arr((x) => x.bytes(4)); r.i32(); } } // vertex colours (flag, colours, revision)
  else if (ct) { r.i32(); if (r.i32()) { r.arr((x) => x.bytes(4)); r.i32(); } } // a flag, then vertex colours with their revision
  const sections = da ? daSections(r, verts.length, idx.length) : r.arr((x) => { x.i32(); const strip = ct ? x.i32() : 0; const s = { first: x.u16(), minV: x.u16(), maxV: x.u16(), unk: x.u16(), faces: x.u16() }; x.i32(); return { ...s, strip, mat: x.idx() }; }, 4096);
  const meshes: Mesh[] = [], missing: string[] = [];
  for (let s = 0; s < sections.length; s++) {
    const sec = sections[s]!;
    if (!sec.faces) continue;
    const mat = skins[s] ? await material(skinPkg, skins[s]!) : await material(pkg, sec.mat);
    if (mat.error) missing.push(`${mat.name || '—'}: ${mat.error}`);
    const remap = new Map<number, number>(), P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [];
    // strips (Chaos Theory): faces + 2 indices, every other triangle flipped, degenerate ones dropped
    const list: number[] = [];
    if (sec.strip) for (let k = 0; k < sec.faces; k++) {
      const a = idx[sec.first + k], b = idx[sec.first + k + 1], c = idx[sec.first + k + 2];
      if (a === undefined || b === undefined || c === undefined || a === b || b === c || a === c) continue;
      if (k & 1) list.push(b, a, c); else list.push(a, b, c);
    }
    else for (let k = 0; k < sec.faces * 3; k++) list.push(idx[sec.first + k] ?? -1);
    for (const v of list) {
      if (v < 0 || v >= verts.length) continue;
      let o = remap.get(v);
      if (o === undefined) {
        o = P.length / 3; remap.set(v, o);
        const x = verts[v]!;
        P.push(x[0]! * S, -x[1]! * S, x[2]! * S); N.push(x[3]!, -x[4]!, x[5]!); U.push(x[6]!, x[7]!);
      }
      I.push(o);
    }
    if (I.length) meshes.push(makeMesh(`${s} · ${mat.name ? mat.name.split('.').pop() : 'без материала'}`, mat, P, N, U, I));
  }
  return { meshes, missing, sections: sections.length, verts: verts.length, tris: idx.length / 3 | 0 };
}

/**
 * Double Agent (single player) sections: [i32, first index, min / max vertex, u16, faces, u32 flags, material] with a few
 * more bytes between them in later builds (4 after the material from licensee ~150, sometimes one more): each section is
 * found by its first index (the running sum of the faces before it) and a vertex range that fits.
 */
function daSections(r: UReader, nv: number, ni: number): Array<{ first: number; minV: number; maxV: number; unk: number; faces: number; strip: number; mat: number }> {
  const n = r.idx();
  if (n < 0 || n > 4096) throw new Error(`StaticMesh: число секций ${n}`);
  const dv = r.dv, out: Array<{ first: number; minV: number; maxV: number; unk: number; faces: number; strip: number; mat: number }> = [];
  let pos = r.pos, first = 0;
  for (let k = 0; k < n; k++) {
    let p = -1;
    for (let q = pos + 4; q <= pos + 24 && q + 14 <= dv.byteLength; q++) {
      const f = dv.getUint16(q, true), lo = dv.getUint16(q + 2, true), hi = dv.getUint16(q + 4, true), faces = dv.getUint16(q + 8, true);
      if (f === first && lo <= hi && hi < nv && first + faces * 3 <= ni) { p = q; break; }
    }
    if (p < 0) throw new Error(`StaticMesh: секция ${k} не найдена`);
    r.pos = p;
    const s = { first: r.u16(), minV: r.u16(), maxV: r.u16(), unk: r.u16(), faces: r.u16() };
    r.u32();
    out.push({ ...s, strip: 0, mat: r.idx() });
    pos = r.pos; first += s.faces * 3;
  }
  return out;
}

// ---------- SkeletalMesh ----------
interface Bone { name: string; q: number[]; t: number[]; parent: number }

/** UE rotations (quaternion x, y, z, w; conjugated for non-root bones) into our space with mirrored Y: [w, x, y, z]. */
const boneQuat = (x: number, y: number, z: number, w: number, root: boolean): number[] => (root ? [w, -x, y, -z] : [w, x, -y, z]);

export async function loadUe2SkeletalMesh(main: VFile, ctx?: LoadContext): Promise<Model> {
  const { pkg, exp, r } = await exportOf(main);
  return ue2Skeletal(pkg, exp, r, true, ctx);
}

const skelCache = new WeakMap<UPackage, Map<UExport, Promise<Mesh[]>>>();

/**
 * A UE2 SkeletalMesh in its bind pose as plain geometry (map actors); skins[i] replaces the material of section i.
 * Vertices go through the bind-pose skin matrices (they include the mesh placement: RotOrigin, MeshScale, MeshOrigin).
 */
export async function ue2SkeletalStatic(pkg: UPackage, exp: UExport, skins: number[] = [], skinPkg: UPackage = pkg): Promise<Mesh[]> {
  let c = skelCache.get(pkg);
  if (!c) skelCache.set(pkg, (c = new Map()));
  let v = c.get(exp);
  if (!v) {
    v = (async () => {
      const m = await ue2Skeletal(pkg, exp, await pkg.reader(exp), false), sk = m.skeleton as NodeSkeleton, S16 = sk.skin;
      return m.meshes.map((ms) => {
        const n = ms.vertexCount, pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const x = ms.pos[i * 3]!, y = ms.pos[i * 3 + 1]!, z = ms.pos[i * 3 + 2]!;
          let ox = 0, oy = 0, oz = 0;
          for (let k = 0; k < 4; k++) {
            const w = ms.weight[i * 4 + k]!;
            if (!w) continue;
            const o = ms.bone[i * 4 + k]! * 16;
            ox += w * (S16[o]! * x + S16[o + 4]! * y + S16[o + 8]! * z + S16[o + 12]!);
            oy += w * (S16[o + 1]! * x + S16[o + 5]! * y + S16[o + 9]! * z + S16[o + 13]!);
            oz += w * (S16[o + 2]! * x + S16[o + 6]! * y + S16[o + 10]! * z + S16[o + 14]!);
          }
          pos[i * 3] = ox; pos[i * 3 + 1] = oy; pos[i * 3 + 2] = oz;
        }
        const idx = Array.from(ms.indices);
        return { ...ms, pos, nor: computeNormals(pos, idx), bone: new Float32Array(0), weight: new Float32Array(0), skinned: false };
      });
    })();
    c.set(exp, v);
  }
  const base = await v;
  if (!skins.some(Boolean)) return base;
  const out: Mesh[] = [];
  for (const ms of base) {
    const si = parseInt(ms.name, 10), ref = Number.isFinite(si) ? skins[si] ?? 0 : 0;
    if (!ref) { out.push(ms); continue; }
    const mat = await material(skinPkg, ref);
    out.push(mat.image ? { ...ms, texture: mat.name, image: mat.image } : ms);
  }
  return out;
}

/**
 * Chaos Theory SkeletalMesh after Points: data not yet understood (per-point lists, collision volumes…), then
 * BoneInfluences (u16 weight, u16 bone), WeightIndices (vertices with k + 1 bones, start) and the RefSkeleton, then the
 * Animation reference. The skeleton is found as the first offset where a whole bone list parses (unit quaternions,
 * parents before children); the weights as the offset from which both arrays end exactly at the skeleton.
 */
function ctSkeleton<B>(pkg: UPackage, r: UReader, nPoints: number, bone: (x: UReader) => B & { q: number[]; parent: number; name: string }) {
  const from = r.pos;
  const tryBones = (o: number): { list: B[]; end: number } | null => {
    r.pos = o;
    try {
      const n = r.idx();
      if (n < 1 || n > 512) return null;
      const list: B[] = [];
      for (let i = 0; i < n; i++) {
        const b = bone(r);
        if (Math.abs(Math.hypot(b.q[0]!, b.q[1]!, b.q[2]!, b.q[3]!) - 1) > 0.01 || (i > 0 && (b.parent < 0 || b.parent >= i))) return null;
        list.push(b);
      }
      return { list, end: r.pos };
    } catch { return null; }
  };
  let at = -1, bones: { list: B[]; end: number } | null = null;
  for (let o = from; o < r.u8.length - 60 && !bones; o++) { bones = tryBones(o); if (bones) at = o; }
  if (!bones) throw new Error('Chaos Theory: скелет меша не найден');
  // the weight arrays end right at the skeleton
  let weightIdx: Array<{ verts: number[]; start: number }> = [], boneInf: Array<{ w: number; b: number }> = [];
  for (let o = from; o < at; o++) {
    r.pos = o;
    try {
      const bi = r.arr((x) => ({ w: x.u16(), b: x.u16() }));
      const wi = r.arr((x) => ({ verts: x.arr((y) => y.u16()), start: x.i32() }));
      if (r.pos !== at || !wi.length) continue;
      let total = 0;
      wi.forEach((w, k) => { total += w.verts.length * (k + 1); });
      if (total !== bi.length || wi.some((w) => w.verts.some((v) => v >= nPoints))) continue;
      weightIdx = wi; boneInf = bi; break;
    } catch { /* not here */ }
  }
  r.pos = bones.end;
  const animRef = r.idx();
  return { bonesRaw: bones.list, animRef, weightIdx, boneInf };
}

export async function ue2Skeletal(pkg: UPackage, exp: UExport, r: UReader, withAnims: boolean, ctx?: LoadContext): Promise<Model> {
  if (pkg.lead) return leadSkeletal(pkg, exp, r, withAnims ? ctx : undefined);
  const props = readProps(pkg, r);
  skip(r, 25 + 16);
  // ULodMesh
  const version = r.i32();
  r.i32(); // VertexCount
  r.arr((x) => x.u32());
  const sc = pkg.sc || pkg.sct;
  if (version <= 1 && !sc) throw new Error(`${exp.name}: старая версия меша ${version}`);
  if (sc) r.arr((x) => x.bytes(38)); // obsolete FMeshTri2
  const textures = r.arr((x) => x.idx(), 4096);
  if (sc && version >= 3) r.arr((x) => x.idx());
  const meshScale = r.vec(), meshOrigin = r.vec(), rot = [r.i32(), r.i32(), r.i32()];
  if (sc) r.arr((x) => x.u16()); // obsolete
  r.arr((x) => x.u16());
  const scFaces = sc ? r.arr((x) => ({ w: [x.u16(), x.u16(), x.u16()], m: x.u16() })) : (r.arr((x) => x.bytes(8)), []);
  r.arr((x) => x.u16());
  const scWedges = sc ? r.arr((x) => ({ v: x.u16(), u: x.f32(), w: x.f32() })) : (r.arr((x) => x.bytes(10)), []);
  const lodMats = r.arr((x) => ({ flags: x.u32(), tex: x.i32() }), 4096);
  skip(r, 4 * 6);
  if (!sc) {
    if (version >= 3) { r.i32(); r.idx(); skip(r, 12 + 12 + 12 + 4 + 12); }
    if (version >= 4) r.f32();
    if (version >= 5) r.i32();
    if (version >= 6) r.u8v();
  } else if (version >= 2) r.i32(); // Splinter Cell writes the version once more
  // USkeletalMesh
  const scPoints = r.arr((x) => x.vec());
  const bone = (x: UReader) => { const name = pkg.name(x.nidx()); x.u32(); const q = [x.f32(), x.f32(), x.f32(), x.f32()], t = x.vec(); x.f32(); x.vec(); x.i32(); const parent = x.i32(); return { name, q, t, parent }; };
  let bonesRaw: Array<ReturnType<typeof bone>>, animRef: number;
  let weightIdx: Array<{ verts: number[]; start: number }>, boneInf: Array<{ w: number; b: number }>;
  if (pkg.sct) ({ bonesRaw, animRef, weightIdx, boneInf } = ctSkeleton(pkg, r, scPoints.length, bone));
  else {
    bonesRaw = r.arr(bone, 1024);
    animRef = r.idx();
    r.i32();
    weightIdx = r.arr((x) => ({ verts: x.arr((y) => y.u16()), start: x.i32() }));
    boneInf = r.arr((x) => ({ w: x.u16(), b: x.u16() }));
  }
  let lods: Lod[] = [], points: number[][] = [], wedges: Array<{ v: number; u: number; w: number }> = [], tris: Array<{ w: number[]; m: number }> = [], infl: Array<{ wt: number; p: number; b: number }> = [];
  if (sc) {
    // Splinter Cell: the LOD mesh faces and wedges with UE1.5-style influences (VWeightIndex k: vertices with k + 1 bones)
    points = scPoints; wedges = scWedges; tris = scFaces;
    weightIdx.forEach((wi, k) => { let at = wi.start; for (const v of wi.verts) for (let j = 0; j <= k; j++) { const bi = boneInf[at++]; if (bi) infl.push({ wt: bi.w / 65535, p: v, b: bi.b }); } });
  } else {
    r.arr((x) => x.nidx()); r.arr((x) => x.nidx()); r.arr((x) => x.bytes(48)); // AttachAliases, AttachBoneNames, AttachCoords
    const tail = (sp = 16, vx = 32, wd = 10) => {
      lods = r.arr((x) => readLod(x, sp, vx, wd), 16);
      r.idx();
      points = lazy(r, (x) => x.vec());
      wedges = lazy(r, (x) => { const w = { v: x.u16(), u: x.f32(), w: x.f32() }; if (wd > 10) x.bytes(wd - 10); return w; });
      tris = lazy(r, (x) => { const w = [x.u16(), x.u16(), x.u16()]; const m = x.u8v(); x.u8v(); x.u32(); return { w, m }; });
      infl = lazy(r, (x) => ({ wt: x.f32(), p: x.u16(), b: x.u16() }));
    };
    if (pkg.vs) {
      // Versus / Double Agent: collision primitives of several editor versions before LODModels (v174: point, capsule and
      // sphere arrays; later records with names); the LOD models are found where they and the base mesh after them parse
      // consistently (wedges on existing points, faces on existing wedges)
      const from = r.pos;
      let found = false;
      for (let o = from; o < Math.min(r.u8.length - 8, from + 0x10000) && !found; o++) {
        // a LOD count (1–8, one byte), then the first LOD's arrays must fit in the object
        const n = r.u8[o]!;
        if (n < 1 || n > 8) continue;
        r.pos = o + 1;
        try { const c1 = r.idx(); if (c1 < 0 || r.pos + c1 * 4 > r.u8.length) continue; r.pos += c1 * 4; const c2 = r.idx(); if (c2 < 0 || r.pos + c2 * 16 > r.u8.length) continue; } catch { continue; }
        // skin points, render vertices and wedges: 16 / 32 / 10 bytes (v174), 20 / 48 / 38 (with normals and tangents) later
        for (const [sp, vx, wd] of [[16, 32, 10], [20, 48, 38]] as const) {
        r.pos = o;
        try {
          tail(sp, vx, wd);
          const l0 = lods[0];
          const base = points.length > 0 && wedges.length > 0 && tris.length > 0;
          if (!l0 || lods.length > 8 || (!base && (!l0.points.length || !(l0.wedges.length || l0.stream.length || l0.softIdx.length)))) continue;
          if (l0.infl.some((i) => i.p >= l0.points.length) || infl.some((i) => i.p >= points.length)) continue;
          if (wedges.some((w) => w.v >= points.length) || tris.some((t) => t.w.some((k) => k >= wedges.length))) continue;
          if (lods.some((l) => l.wedges.some((w) => w.v >= l.points.length) || l.faces.some((f) => f.w.some((k) => k >= l.wedges.length)))) continue;
          found = true;
          break;
        } catch { /* not here */ }
        }
      }
      if (!found) throw new Error(`${exp.name}: модели LOD не найдены`);
    } else tail();
  }

  // geometry: the base mesh; if empty, LOD 0 (rigid sections and/or smooth faces)
  let geo: { points: number[][]; wedges: Array<{ v: number; u: number; w: number }>; infl: Array<{ wt: number; p: number; b: number }>; faces: Array<{ w: number[]; m: number }> };
  if (points.length && wedges.length && tris.length) geo = { points, wedges, infl, faces: tris };
  else {
    const l = lods[0];
    if (!l || !l.points.length) throw new Error(`${exp.name}: в SkeletalMesh нет геометрии`);
    const faces: Array<{ w: number[]; m: number }> = [];
    if (!l.wedges.length && (l.stream.length || l.softIdx.length)) {
      // only the render vertex stream (position, normal, UV) or section points and indices: without influences, bound to the root
      const src = l.stream.length ? l.stream : l.points.map((p) => [p[0]!, p[1]!, p[2]!, 0, 0, 0, 0, 0]);
      const pts = src.map((v) => [v[0]!, v[1]!, v[2]!]), wd = src.map((v, i) => ({ v: i, u: v[6]!, w: v[7]! }));
      for (const s of l.soft) for (let i = 0; i < s.numFaces; i++) faces.push({ w: [0, 1, 2].map((k) => l.softIdx[s.firstFace * 3 + i * 3 + k] ?? 0), m: s.mat });
      for (const s of l.rigid) for (let i = 0; i < s.numFaces; i++) faces.push({ w: [0, 1, 2].map((k) => l.rigidIdx[s.firstFace * 3 + i * 3 + k] ?? 0), m: s.mat });
      geo = { points: pts, wedges: wd, infl: [], faces };
    } else {
    for (const s of l.soft) for (let i = 0; i < s.numFaces; i++) { const f = l.faces[s.firstFace + i]; if (f) faces.push({ w: f.w, m: s.mat }); }
    for (const s of l.rigid) for (let i = 0; i < s.numFaces; i++) faces.push({ w: [0, 1, 2].map((k) => l.rigidIdx[s.firstFace * 3 + i * 3 + k] ?? 0), m: s.mat });
    geo = { points: l.points, wedges: l.wedges, infl: l.infl, faces };
    }
  }

  // bones: local in our space, world bind
  const bones: Bone[] = bonesRaw.map((b, i) => ({ name: b.name, q: boneQuat(b.q[0]!, b.q[1]!, b.q[2]!, b.q[3]!, i === 0), t: [b.t[0]! * S, -b.t[1]! * S, b.t[2]! * S], parent: i === 0 ? -1 : b.parent }));
  const local = bones.map((b) => { const m = new Float64Array(16); compose(b.t, b.q, [1, 1, 1], m); return m; });
  const world: Float64Array[] = [];
  bones.forEach((b, i) => { world[i] = b.parent >= 0 && b.parent < i ? mulCol(world[b.parent]!, local[i]!) : local[i]!; });
  // mesh placement (the root's parent): rotation RotOrigin · scale MeshScale · offset −MeshOrigin
  const place = placement(meshScale, meshOrigin, rot);
  const nodes: SkeletonNode[] = [{ name: 'Mesh', parent: -1, local: place, offset: null, helper: true }];
  bones.forEach((b, i) => nodes.push({ name: b.name, parent: (b.parent >= 0 ? b.parent : -1) + 1, local: local[i]!, offset: affineInv(world[i]!) }));

  // influences per point (up to the 4 heaviest)
  const byPoint: Array<Array<[number, number]>> = geo.points.map(() => []);
  for (const f of geo.infl) if (f.p < byPoint.length && f.b < bones.length && f.wt > 1e-6) byPoint[f.p]!.push([f.b + 1, f.wt]);
  for (const l of byPoint) { l.sort((a, b) => b[1] - a[1]); if (l.length > 4) { l.length = 4; } const s = l.reduce((a, x) => a + x[1], 0) || 1; for (const x of l) x[1] /= s; }
  // normals per point (from faces, in our space)
  const PP = geo.points.map((p) => [p[0]! * S, -p[1]! * S, p[2]! * S]);
  const PN = geo.points.map(() => [0, 0, 0]);
  for (const f of geo.faces) {
    const [a, b, c] = f.w.map((w) => geo.wedges[w]?.v ?? 0) as [number, number, number];
    const A = PP[a], B = PP[b], C = PP[c];
    if (!A || !B || !C) continue;
    const e1 = [B[0]! - A[0]!, B[1]! - A[1]!, B[2]! - A[2]!], e2 = [C[0]! - A[0]!, C[1]! - A[1]!, C[2]! - A[2]!];
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) PN[v]![k]! += n[k]!;
  }
  // meshes by material
  const groups = new Map<number, number[]>();
  for (const f of geo.faces) { let g = groups.get(f.m); if (!g) groups.set(f.m, (g = [])); g.push(...f.w); }
  const meshes: Mesh[] = [], missing: string[] = [];
  for (const [m, list] of [...groups].sort((a, b) => a[0] - b[0])) {
    const lm = lodMats[m], texRef = lm ? textures[lm.tex] ?? 0 : textures[m] ?? 0;
    let mat = await material(pkg, texRef);
    if (!mat.image) {
      // the game assigns character textures: "name_mNN_tail" → "name_tSS_mNN_tail" or "name_tSS_tail" (SS = section number)
      const mm = /^(.*?)_(m\d\d)((?:_[a-z]+)?)$/i.exec(exp.name), ss = String(m).padStart(2, '0');
      const cands: Array<string | RegExp> = mm ? [`${mm[1]}_t${ss}_${mm[2]}${mm[3]}`, `${mm[1]}_t${ss}${mm[3]}`, `${mm[1]}_t${ss}`] : [];
      // an armor piece "race_m003_l" → "race_m003_tNN_l" (the first variant); an item on the ground "drop_race_m001_t17_l_m00" → "race_m001_t17_l"
      const part = /^(.+_m\d{3})_([a-z]{1,2})$/i.exec(exp.name), drop = /^drop_(.+_m\d{3}_t\d\d_[a-z]{1,2})_m\d\d$/i.exec(exp.name);
      if (drop) cands.unshift(drop[1]!);
      if (part) cands.push(new RegExp(`^${part[1]!.toLowerCase()}_t\\d\\d_${part[2]!.toLowerCase()}$`));
      // monster variants: "ogre_mage_m00" → "ogre_t00", "wolf_bi_m00" → "wolf_t00", "virud_lizardman_shaman_a_m00" → "virud_lizardman_t00";
      // some textures in the package exist only as "…_tSS_ori" sources
      if (mm) {
        const words = mm[1]!.split('_');
        for (let k = words.length; k >= 1; k--) {
          const stem = words.slice(0, k).join('_');
          for (const suf of ['', '_ori', '_sh']) cands.push(`${stem}_t${ss}${suf}`);
        }
      }
      for (const c of cands) { const hit = typeof c === 'string' ? findMaterialByName(c) : findMaterialMatching(c); if (hit) { const g = await material(hit.pkg, hit.ref); if (g.image) { mat = { ...g, name: g.name + ' (по имени меша)' }; break; } } }
    }
    if (lm && lm.flags & 0x6) mat.alpha = mat.alpha === 'none' ? 'test' : mat.alpha;
    if (!mat.image) missing.push(`${m}: ${mat.name || 'нет текстуры в меше'}${mat.error ? ' — ' + mat.error : ''}`);
    const remap = new Map<number, number>(), P: number[] = [], N: number[] = [], U: number[] = [], B: number[] = [], W: number[] = [], I: number[] = [];
    for (const wi of list) {
      let o = remap.get(wi);
      if (o === undefined) {
        const w = geo.wedges[wi];
        if (!w || w.v >= PP.length) continue;
        o = P.length / 3; remap.set(wi, o);
        P.push(...PP[w.v]!);
        const n = PN[w.v]!, len = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
        N.push(n[0]! / len, n[1]! / len, n[2]! / len);
        U.push(w.u, w.w);
        const inf = byPoint[w.v]!;
        for (let k = 0; k < 4; k++) { B.push(inf[k]?.[0] ?? (k === 0 ? 1 : 0)); W.push(inf[k]?.[1] ?? (k === 0 && !inf.length ? 1 : 0)); }
      }
      I.push(o);
    }
    if (I.length) meshes.push(makeMesh(`${m} · ${mat.name ? mat.name.split('.').pop() : 'материал ' + m}`, mat, P, N, U, I, B, W));
  }
  if (!meshes.length) throw new Error(`${exp.name}: в SkeletalMesh нет треугольников`);
  const skeleton = new NodeSkeleton(nodes);
  skeleton.pose(null, 0, false);

  // animations: the mesh's reference and this package's MeshAnimation sets with the same bones
  const motions: NodeMotion[] = [];
  const boneIdx = new Map(bones.map((b, i) => [b.name.toLowerCase(), i]));
  const sets: Array<{ pkg: UPackage; exp: UExport }> = [];
  const own = withAnims && animRef ? await resolveObj(pkg, animRef) : null;
  if (own && own.exp.className === 'MeshAnimation') sets.push(own);
  else if (withAnims && !pkg.sct)
    // no reference: the package's sets with the same bones (by the object start: the bone list)
    for (const e of pkg.exports) {
      if (e.className !== 'MeshAnimation') continue;
      try {
        const names = await animBones(pkg, e);
        if (names.filter((n) => boneIdx.has(n.toLowerCase())).length >= Math.max(3, names.length * 0.8) && names.length <= bones.length + 4) sets.push({ pkg, exp: e });
      } catch { /* not a bone set */ }
    }
  const animInfo: string[] = [];
  const addSets = async (list: Array<{ pkg: UPackage; exp: UExport }>, many: boolean) => {
    for (const s of list) {
      try {
        const a = await readAnimation(s.pkg, s.exp);
        for (const seq of a.seqs) motions.push(toMotion(seq, a.bones, boneIdx, bones, s.exp.name, many));
        animInfo.push(`${s.exp.name}: ${a.seqs.length}`);
      } catch (e) { animInfo.push(`${s.exp.name}: ошибка — ${(e as Error).message}`); }
    }
  };
  await addSets(sets, sets.length > 1);
  // Chaos Theory: the characters' animations live in shared packages (NPC.ukx, CoopAnims.ukx…) chosen by the pawn
  // classes, the meshes' own references hold a few level sets at most; so the opened packages' sets with the same
  // skeleton are added (the exact bone list, else the same bone count, else ±4 bones with 90 % of the names), largest first
  if (withAnims && pkg.sct) {
    const more: Array<{ pkg: UPackage; exp: UExport; exact: boolean; len: number }> = [];
    // with its own set (SamBase for Sam's outfits, Chimpanzee) only the sets of that very skeleton
    const ownBones = sets.length ? (await animBones(sets[0]!.pkg, sets[0]!.exp).catch(() => [] as string[])).join('/').toLowerCase() || null : null;
    for (const other of openedPackages().values()) {
      for (const e of other.exports) {
        if (e.className !== 'MeshAnimation' || sets.some((x) => x.exp === e)) continue;
        try {
          const names = await animBones(other, e);
          const hit = names.filter((n) => boneIdx.has(n.toLowerCase())).length;
          const exact = hit === names.length && names.length === bones.length;
          if (ownBones) { if (names.join('/').toLowerCase() === ownBones) more.push({ pkg: other, exp: e, exact: true, len: names.length }); continue; }
          // small rigs (doors, cameras) only take their own package's sets, as other games
          if (names.length < 8) { if (other === pkg && hit >= Math.max(1, names.length * 0.8) && names.length <= bones.length + 4) more.push({ pkg: other, exp: e, exact, len: names.length }); continue; }
          if (Math.abs(names.length - bones.length) <= 4 && hit >= names.length * 0.9) more.push({ pkg: other, exp: e, exact, len: names.length });
        } catch { /* not a bone set */ }
      }
    }
    // the same skeleton if there is one, else the nearest bone count (not Sam's 61 bones for a 64-bone guard)
    const near = Math.min(...more.map((m) => Math.abs(m.len - bones.length)));
    const best = ownBones || more.some((m) => m.exact) ? more.filter((m) => m.exact) : more.filter((m) => Math.abs(m.len - bones.length) === near);
    best.sort((a, b) => b.exp.size - a.exp.size);
    // Double Agent single player: every level package carries sets for the shared 64-bone rig, hundreds in all —
    // the mesh's own package first, then the shared npc.ukx, then the rest, up to ~8 MB of animation data (~0.5 GB of JS heap)
    if (pkg.scda) {
      const rank = (x: { pkg: UPackage }) => (x.pkg === pkg ? 0 : /^npc\b/i.test(x.pkg.fileName.replace(/^.*[\\/]/, '')) ? 1 : 2);
      best.sort((a, b) => rank(a) - rank(b) || b.exp.size - a.exp.size);
      let budget = 8 << 20;
      const keep = best.filter((x) => { if (budget <= 0) return false; budget -= x.exp.size; return true; });
      if (keep.length < best.length) animInfo.push(`наборов для этого скелета ${best.length}, загружены ${keep.length} (свой пакет и npc.ukx первыми)`);
      best.splice(0, best.length, ...keep);
    }
    await addSets(best, true);
  }
  const info = [
    `Unreal Engine 2 SkeletalMesh: ${pkg.objPath(pkg.exports.indexOf(exp) + 1)} (пакет v${pkg.ver}/${pkg.lic}, меш v${version})`,
    `Костей ${bones.length}, точек ${geo.points.length}, вершин ${geo.wedges.length}, треугольников ${geo.faces.length}${points.length ? '' : ' (из LOD 0)'}`,
    animInfo.length ? `Анимации: ${animInfo.join('; ')}` : 'Анимаций для этого скелета в пакете нет',
  ];
  if (missing.length) info.push(`Материалы без текстуры: ${[...new Set(missing)].join("; ")}`);
  void props;
  return { meshes, skeleton, motions, bounds: skinnedBounds(skeleton, meshes), flipZ: false, defaultZUp: true, cameraYaw: Math.PI / 2, info }; // UE characters face along +X
}

interface Lod { points: number[][]; wedges: Array<{ v: number; u: number; w: number }>; infl: Array<{ wt: number; p: number; b: number }>; faces: Array<{ w: number[] }>; soft: Sec[]; rigid: Sec[]; rigidIdx: number[]; softIdx: number[]; stream: number[][] }
interface Sec { mat: number; firstFace: number; numFaces: number }

/** FStaticLODModel (the common UE2 scheme; Lineage-specific fields exist only in late chronicles). */
function readLod(r: UReader, skinPoint = 16, vertex = 32, wedge = 10): Lod {
  r.arr((x) => x.u32());
  r.arr((x) => x.bytes(skinPoint));
  r.i32();
  const sec = (x: UReader): Sec => { const mat = x.u16(); x.u16(); x.u16(); x.u16(); x.u16(); x.u16(); x.u16(); const firstFace = x.u16(), numFaces = x.u16(); return { mat, firstFace, numFaces }; };
  const soft = r.arr(sec, 4096), rigid = r.arr(sec, 4096);
  const softIdx = r.arr((x) => x.u16()); r.i32();
  const rigidIdx = r.arr((x) => x.u16()); r.i32();
  r.i32(); r.i32(); r.i32();
  const stream = r.arr((x) => { const v = [x.f32(), x.f32(), x.f32(), x.f32(), x.f32(), x.f32(), x.f32(), x.f32()]; if (vertex > 32) x.bytes(vertex - 32); return v; });
  const infl = lazy(r, (x) => ({ wt: x.f32(), p: x.u16(), b: x.u16() }));
  const wedges = lazy(r, (x) => { const w = { v: x.u16(), u: x.f32(), w: x.f32() }; if (wedge > 10) x.bytes(wedge - 10); return w; });
  const faces = lazy(r, (x) => { const w = [x.u16(), x.u16(), x.u16()]; x.u16(); return { w }; });
  const points = lazy(r, (x) => x.vec());
  skip(r, 4 * 6);
  return { points, wedges, infl, faces, soft, rigid, rigidIdx, softIdx, stream };
}

/** Mesh placement matrix in our space: R(RotOrigin) · diag(MeshScale) · T(−MeshOrigin), with Y mirrored. */
function placement(scale: number[], origin: number[], rot: number[]): Float64Array {
  const a = (v: number) => (v * Math.PI) / 32768, P = a(rot[0]!), Y = a(rot[1]!), R = a(rot[2]!);
  const CP = Math.cos(P), SP = Math.sin(P), CY = Math.cos(Y), SY = Math.sin(Y), CR = Math.cos(R), SR = Math.sin(R);
  const ax = [[CP * CY, CP * SY, SP], [SR * SP * CY - CR * SY, SR * SP * SY + CR * CY, -SR * CP], [-(CR * SP * CY + SR * SY), CY * SR - CR * SP * SY, CR * CP]];
  // in UE: M = [ax0 ax1 ax2] (columns) · diag(s); in ours: S·M·S (S mirrors Y)
  const m = new Float64Array(16), sg = [1, -1, 1];
  for (let c = 0; c < 3; c++) for (let rr = 0; rr < 3; rr++) m[c * 4 + rr] = sg[rr]! * ax[c]![rr]! * scale[c]! * sg[c]!;
  m[15] = 1;
  const o = [origin[0]! * S, -origin[1]! * S, origin[2]! * S];
  for (let rr = 0; rr < 3; rr++) m[12 + rr] = -(m[rr]! * o[0]! + m[4 + rr]! * o[1]! + m[8 + rr]! * o[2]!);
  return m;
}

function affineInv(M: ArrayLike<number>): Float64Array {
  const a = M[0]!, b = M[4]!, c = M[8]!, d = M[1]!, e = M[5]!, f = M[9]!, g = M[2]!, h = M[6]!, i = M[10]!;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1;
  const inv = [A / det, B / det, C / det, -(b * i - c * h) / det, (a * i - c * g) / det, -(a * h - b * g) / det, (b * f - c * e) / det, -(a * f - c * d) / det, (a * e - b * d) / det];
  const o = new Float64Array(16);
  // inv holds the cofactors row by row: the inverse is their transpose / det
  for (let rr = 0; rr < 3; rr++) for (let cc = 0; cc < 3; cc++) o[cc * 4 + rr] = inv[cc * 3 + rr]!;
  for (let rr = 0; rr < 3; rr++) o[12 + rr] = -(o[rr]! * M[12]! + o[4 + rr]! * M[13]! + o[8 + rr]! * M[14]!);
  o[15] = 1;
  return o;
}

// ---------- MeshAnimation ----------
/** Bone names of a set: properties, version, RefBones at the start of the object. */
async function animBones(pkg: UPackage, exp: UExport): Promise<string[]> {
  for (let n = 8192; ; n *= 4) {
    try {
      const r = await pkg.readerHead(exp, n);
      readProps(pkg, r); r.i32();
      return r.arr((x) => { const nm = pkg.name(x.nidx()); x.u32(); x.i32(); return nm; }, 1024);
    } catch (e) { if (n >= exp.size) throw e; }
  }
}
interface Track { quat: number[][]; pos: number[][]; time: number[] }
interface Seq { name: string; frames: number; rate: number; trackTime: number; tracks: Track[] }
/** Chaos Theory quaternion, "smallest three": the largest component (index in 2 bits) is restored, the others ±1/√2. */
export function ctQuat(r: UReader, packed: boolean): number[] {
  let idx: number, c: number[];
  if (packed) { const v = r.u32(); idx = v >>> 30; c = [(v >>> 20) & 1023, (v >>> 10) & 1023, v & 1023].map((x) => ((x - 511) / 511) * Math.SQRT1_2); } else {
    const w = [r.u16(), r.u16(), r.u16()]; idx = ((w[1]! >> 15) << 1) | (w[0]! >> 15); c = w.map((x) => (((x & 0x7fff) - 16383) / 16383) * Math.SQRT1_2);
  }
  const q = [0, 0, 0, 0];
  q[idx] = Math.sqrt(Math.max(0, 1 - c[0]! * c[0]! - c[1]! * c[1]! - c[2]! * c[2]!));
  for (let i = 0, j = 0; i < 4; i++) if (i !== idx) q[i] = c[j++]!;
  return q;
}

/**
 * Chaos Theory moves: TrackTime, the first bone, flags (1: 4-byte quaternions instead of 6, 2: float positions instead
 * of int16 / 100) and the bone tracks — key times as bytes, quaternion and position byte counts — then the root
 * track and the root motion tracks (6-byte quaternions, float positions) that are skipped.
 */
export function ctMoves(r: UReader, da = false): Array<{ trackTime: number; tracks: Track[] }> {
  const track = (x: UReader, packed: boolean, floats: boolean): Track => {
    // Double Agent (single player): a fourth u16 in the track head — bytes of scale keys (3 floats) after the positions
    const n = x.u16(), qb = x.u16(), pb = x.u16(), sb = da ? x.u16() : 0;
    const end = x.pos + n + qb + pb + sb, qs = packed ? 4 : 6, ps = floats ? 12 : 6;
    if (qb % qs || pb % ps) throw new Error(`Chaos Theory: неверная дорожка анимации (${n}/${qb}/${pb})`);
    const time = Array.from(x.bytes(n));
    const quat = Array.from({ length: qb / qs }, () => ctQuat(x, packed));
    const pos = Array.from({ length: pb / ps }, () => (floats ? x.vec() : [x.i16() / 100, x.i16() / 100, x.i16() / 100]));
    x.pos = end;
    return { quat, pos, time };
  };
  return r.arr((x) => {
    const trackTime = x.f32(), first = x.i32(), flags = x.u32();
    const tracks: Track[] = Array.from({ length: Math.max(0, first) }, () => ({ quat: [], pos: [], time: [] }));
    tracks.push(...x.arr((y) => track(y, (flags & 1) !== 0, (flags & 2) !== 0), 1024));
    track(x, false, true);
    for (let k = x.u8v(); k > 0; k--) track(x, false, true);
    // Double Agent: a second list of such tracks
    if (da) for (let k = x.u8v(); k > 0; k--) track(x, false, true);
    return { trackTime, tracks };
  }, 100000);
}

/**
 * Parsed animation sets, least recently used dropped beyond ~16 MB of source data (decoded keys take tens of times
 * more: Double Agent / Chaos Theory characters pull hundreds of sets).
 */
const animCache = new Map<UExport, Promise<{ bones: string[]; seqs: Seq[] }>>();
let animCacheBytes = 0;
const ANIM_CACHE = 16 << 20;
function animCacheTouch(exp: UExport, p: Promise<{ bones: string[]; seqs: Seq[] }>): void {
  if (animCache.delete(exp)) animCacheBytes -= exp.size;
  animCache.set(exp, p); animCacheBytes += exp.size;
  for (const k of animCache.keys()) { if (animCacheBytes <= ANIM_CACHE || k === exp) break; animCache.delete(k); animCacheBytes -= k.size; }
}

/**
 * Splinter Cell compressed motion (UMeshAnimation version ≥ 1000/2000, after the sequences): an old fixed-point set,
 * then CompressType and four sets of chunks with 3-component quaternions (W restored), positions as floats or
 * int16 / 64, times as uint16 or uint8. The set named by CompressType replaces the plain moves.
 */
function scMoves(r: UReader, version: number, plain: Array<{ trackTime: number; tracks: Track[] }>): Array<{ trackTime: number; tracks: Track[] }> {
  const q3 = (y: UReader) => { const x = y.i16() / 32767, yy = y.i16() / 32767, z = y.i16() / 32767, w2 = 1 - (x * x + yy * yy + z * z); return [x, yy, z, w2 > 0 ? Math.sqrt(w2) : 0]; };
  const v16 = (y: UReader) => [y.i16() / 64, y.i16() / 64, y.i16() / 64];
  const q4 = (y: UReader) => [y.i16() / 32767, y.i16() / 32767, y.i16() / 32767, y.i16() / 32767];
  const analog = (x: UReader): Track => ({ quat: x.arr(q4), pos: x.arr((y) => y.vec()), time: x.arr((y) => y.u16()) });
  const old = version >= 1000 ? (() => {
    const oldCompression = r.i32();
    const t0 = r.arr((x) => { x.vec(); const trackTime = x.f32(); x.i32(); x.u32();
      const tracks = x.arr((y) => ({ quat: y.arr(q4), pos: y.arr((z) => { const v = v16(z); z.i16(); return v; }), time: y.arr((z) => z.u16()) }), 1024);
      return { trackTime, tracks }; }, 100000);
    return oldCompression && t0.length ? t0 : null;
  })() : null;
  if (version < 2000) return old ?? plain;
  const type = r.i32();
  const set = (q: (y: UReader) => number[], p: (y: UReader) => number[], t: (y: UReader) => number) => r.arr((x) => {
    x.vec(); const trackTime = x.f32(); x.i32(); x.u32(); x.arr((y) => y.i32());
    const tracks = x.arr((y) => ({ quat: y.arr(q), pos: y.arr(p), time: y.arr(t) }), 1024);
    analog(x);
    return { trackTime, tracks };
  }, 100000);
  const sets = [set(q3, (y) => y.vec(), (y) => y.u16()), set(q3, v16, (y) => y.u16()), set(q3, (y) => y.vec(), (y) => y.u8v()), set(q3, v16, (y) => y.u8v())];
  return (type >= 1 && type <= 4 && sets[type - 1]!.length ? sets[type - 1]! : null) ?? old ?? plain;
}

export function readAnimation(pkg: UPackage, exp: UExport): Promise<{ bones: string[]; seqs: Seq[] }> {
  let p = animCache.get(exp);
  if (p) animCacheTouch(exp, p);
  if (!p) animCacheTouch(exp, (p = (async () => {
    const r = await pkg.reader(exp);
    readProps(pkg, r);
    const version = r.i32();
    const bones = r.arr((x) => { const n = pkg.name(x.nidx()); x.u32(); x.i32(); return n; }, 1024);
    const sc = pkg.sc;
    const q16 = (y: UReader) => [y.i16() / 32767, y.i16() / 32767, y.i16() / 32767, y.i16() / 32767];
    const track = (x: UReader): Track => {
      // Splinter Cell (licensee ≥ 13): no flags, quaternions as 4 × int16, times as uint16 (licensee 10: the usual track)
      if (sc && pkg.lic >= 13) { const quat = x.arr(q16), pos = x.arr((y) => y.vec()), time = x.arr((y) => y.u16()); return { quat, pos, time }; }
      // Chaos Theory Versus: flags, quaternions 4 × int16, positions 3 × int16 / 32, times uint16
      if (pkg.vs) { x.u32(); const quat = x.arr(q16), pos = x.arr((y) => [y.i16() / 32, y.i16() / 32, y.i16() / 32]), time = x.arr((y) => y.u16()); return { quat, pos, time }; }
      x.u32(); const quat = x.arr((y) => [y.f32(), y.f32(), y.f32(), y.f32()]), pos = x.arr((y) => y.vec()), time = x.arr((y) => y.f32()); return { quat, pos, time };
    };
    let moves = pkg.sct ? ctMoves(r, pkg.scda) : r.arr((x) => { x.vec(); const trackTime = x.f32(); x.i32(); x.u32(); x.arr((y) => y.i32()); const tracks = x.arr(track, 1024); track(x); return { trackTime, tracks }; }, 100000);
    const seqs = r.arr((x) => {
      if (pkg.ver >= 115) x.f32();
      const name = pkg.name(x.nidx());
      x.arr((y) => y.nidx());
      x.i32();
      const frames = x.i32();
      x.arr((y) => { y.f32(); y.nidx(); if (sc || pkg.sct) y.idx(); if (pkg.sct) y.idx(); if (pkg.ver >= 112) y.idx(); });
      const rate = x.f32();
      if (sc || pkg.sct) x.u8v();
      if (pkg.sct) { x.i32(); x.u8v(); for (let k = 0; k < 2; k++) x.arr((y) => { y.idx(); y.f32(); y.f32(); y.i32(); }); }
      if (pkg.scda) x.i32(); // Double Agent single player: one more i32
      if (pkg.l2) { x.i32(); x.i32(); x.i32(); x.idx(); } // Lineage II
      return { name, frames, rate };
    }, 100000);
    if (sc && version >= 1000) moves = scMoves(r, version, moves);
    return { bones, seqs: seqs.map((s, i) => ({ ...s, trackTime: moves[i]?.trackTime ?? s.frames, tracks: moves[i]?.tracks ?? [] })) };
  })()));
  return p;
}

function toMotion(seq: Seq, animBones: string[], boneIdx: Map<string, number>, bones: Bone[], set: string, showSet: boolean): NodeMotion {
  const chan = new Map<number, NodeChannel>(), frames = Math.max(1, seq.frames), k = seq.trackTime > 0 ? frames / seq.trackTime : 1;
  seq.tracks.forEach((t, j) => {
    const bi = boneIdx.get((animBones[j] ?? '').toLowerCase());
    if (bi === undefined || !t.quat.length) return;
    const root = bi === 0, n = Math.max(t.quat.length, t.pos.length, 1);
    const times = t.time.length >= n ? t.time.map((x) => x * k) : Array.from({ length: n }, (_, i) => (i * frames) / n);
    const rot: Array<[number, number[]]> = [], pos: Array<[number, number[]]> = [];
    // a constant channel keeps one key (Chaos Theory characters: thousands of sequences)
    for (let i = 0; i < (t.quat.length > 1 ? n : 1); i++) {
      const q = t.quat[Math.min(i, t.quat.length - 1)]!;
      rot.push([times[i]!, boneQuat(q[0]!, q[1]!, q[2]!, q[3]!, root)]);
    }
    for (let i = 0; i < (t.pos.length > 1 ? n : 1); i++) {
      const p = t.pos.length ? t.pos[Math.min(i, t.pos.length - 1)]! : null;
      pos.push([times[i]!, p ? [p[0]! * S, -p[1]! * S, p[2]! * S] : bones[bi]!.t]);
    }
    // looping: the last key blends into the first by the end of the sequence
    if (n > 1 && times[n - 1]! < frames) { if (rot.length > 1) rot.push([frames, rot[0]![1]]); if (pos.length > 1) pos.push([frames, pos[0]![1]]); }
    chan.set(bi + 1, { pos, rot, scl: null });
  });
  const rate = seq.rate > 0 ? seq.rate : 30;
  return { kind: 'node', name: showSet ? `${seq.name} · ${set}` : seq.name, tps: rate, chan, duration: frames / rate, frames };
}

