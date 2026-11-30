// Unreal Engine 1–2 maps: Lineage II / UT2004 / Unreal II (.unr, .ut2, .un2) and UE1 (Unreal, UT99 .unr).
// Terrain: a G16 height map (TerrainMap), step TerrainScale (X, Y per cell, Z per 1/256 of height from 32768),
// centre = Location; layers are textures with AlphaMap masks (per-vertex blending, as in Far Cry 2), holes come from
// QuadVisibilityBitmap. Actors: StaticMesh, Location, Rotation, DrawScale, DrawScale3D, Skins; UE1 actors drawn as meshes
// (DT_Mesh) take Mesh / skins / DrawScale from the class defaults (ue1class.ts). UE space is left-handed: Y is mirrored,
// ×0.01 = metres (as for meshes). The level BSP (the largest Model) is built from its nodes and surfaces (bsp.ts).
import { boundsOf, computeNormals } from '@gmvjs/core/geometry';
import { bspPolys, levelModel, PF, readBsp, readBspOld } from './bsp';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { DecodedImage, Mesh, Model, VFile } from '@gmvjs/core/types';
import { resolveObj } from './ue2archive';
import { classDefaults } from './ue1class';
import { ue1FrameParts, UE1_MESH_CLASSES } from './ue1mesh';
import { material, staticMeshParts, ue2SkeletalStatic } from './ue2mesh';
import { decodeL2, isSdc, unpackSdc, propNum, propObj, readProps, skipStateFrame, UPackage, UReader, type UExport, type UProp } from './ue2pkg';
import { decodeUeTexture, readUeTextureMip, TEXF } from './ue2tex';

const S = 0.01;

/** Value of a Vector / Rotator struct property (binary). */
export function propVec(p: Map<string, UProp>, k: string, def: number[]): number[] {
  const v = p.get(k)?.value as { struct?: string; data?: Uint8Array } | undefined;
  if (!v?.data || v.data.length < 12) return def;
  const dv = new DataView(v.data.buffer, v.data.byteOffset, 12);
  return v.struct === 'Rotator' ? [dv.getInt32(0, true), dv.getInt32(4, true), dv.getInt32(8, true)] : [dv.getFloat32(0, true), dv.getFloat32(4, true), dv.getFloat32(8, true)];
}

/** UE rotation axes (Pitch, Yaw, Roll in 1/65536 of a turn): X, Y, Z as in FRotationMatrix. */
export function rotatorAxes(r: number[]): number[][] {
  const a = (v: number) => (v * Math.PI) / 32768, P = a(r[0]!), Y = a(r[1]!), R = a(r[2]!);
  const CP = Math.cos(P), SP = Math.sin(P), CY = Math.cos(Y), SY = Math.sin(Y), CR = Math.cos(R), SR = Math.sin(R);
  return [[CP * CY, CP * SY, SP], [SR * SP * CY - CR * SY, SR * SP * SY + CR * CY, -SR * CP], [-(CR * SP * CY + SR * SY), CY * SR - CR * SP * SY, CR * CP]];
}

/** Actor matrix in our space (column-major): T(Location) · R(Rotation) · scale, with Y mirrored. */
export function actorMatrix(loc: number[], rot: number[], scale: number[]): number[] {
  const ax = rotatorAxes(rot), sg = [1, -1, 1], M = new Array(16).fill(0);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) M[c * 4 + r] = sg[r]! * ax[c]![r]! * scale[c]! * sg[c]!;
  M[12] = loc[0]! * S; M[13] = -loc[1]! * S; M[14] = loc[2]! * S; M[15] = 1;
  return M;
}

/** Reference array (a dynamic object array property). */
function objList(pkg: UPackage, p: UProp | undefined): number[] {
  const v = p?.value as { array?: Uint8Array } | undefined;
  if (!v?.array) return typeof p?.value === 'number' ? [p.value] : [];
  try { const r = new UReader(v.array, pkg.ver, pkg.lic); return r.arr((x) => x.idx(), 256); } catch { return []; }
}

/**
 * An actor's own properties. Conviction: some actors (NPCs of later levels) store them as several lists one after another —
 * the subclass's own fields, then the pawn's (Location, LegoSytemPreset…): the following lists add what is not there yet.
 */
async function actorProps(pkg: UPackage, e: UExport): Promise<Map<string, UProp>> {
  const r = await pkg.reader(e); skipStateFrame(e, r);
  const own = readProps(pkg, r);
  for (let k = 0; pkg.lead && k < 4 && r.pos < r.u8.length - 8; k++) {
    const at = r.pos;
    try { for (const [n, v] of readProps(pkg, r)) if (!own.has(n)) own.set(n, v); } catch { break; }
    if (r.pos <= at) break;
  }
  return own;
}

interface Layer { tex: DecodedImage | null; name: string; alpha: Float32Array | null; us: number; vs: number }

/** Terrain: a mesh per layer (the bottom one is the base, the others are overlays with per-vertex opacity). */
async function terrain(pkg: UPackage, props: Map<string, UProp>, info: string[]): Promise<Mesh[]> {
  const hRef = propObj(props, 'TerrainMap'), hit = hRef ? await resolveObj(pkg, hRef) : null;
  if (!hit) { info.push(`Ландшафт: карта высот ${hRef ? pkg.objPath(hRef) : '—'} не найдена (откройте папку игры: Textures/T_xx_yy.utx)`); return []; }
  const hm = await readUeTextureMip(hit.pkg, hit.exp);
  if (hm.fmt !== TEXF.G16) { info.push(`Ландшафт: карта высот в формате ${hm.fmt}, ожидался G16`); return []; }
  const W = hm.w, H = hm.h, hv = new DataView(hm.data.buffer, hm.data.byteOffset, hm.data.byteLength);
  const sc = propVec(props, 'TerrainScale', [64, 64, 64]), loc = propVec(props, 'Location', [0, 0, 0]);
  const height = (i: number, j: number) => hv.getUint16((Math.min(H - 1, j) * W + Math.min(W - 1, i)) * 2, true);
  // cell visibility: bits per cell (j·W + i), 1 = visible
  const vis = (props.get('QuadVisibilityBitmap')?.value as { array?: Uint8Array } | undefined)?.array;
  let visBits: Uint8Array | null = null;
  if (vis) { try { const r = new UReader(vis, pkg.ver, pkg.lic), n = r.idx(); visBits = r.bytes(Math.min(n * 4, r.u8.length - r.pos)); } catch { visBits = null; } }
  const quadVisible = (i: number, j: number) => { if (!visBits) return true; const b = j * W + i; return ((visBits[b >> 3] ?? 255) >> (b & 7)) & 1; };
  // vertices in our space
  const nv = W * H, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = j * W + i;
    const x = loc[0]! + (i - W / 2) * sc[0]!, y = loc[1]! + (j - H / 2) * sc[1]!, z = loc[2]! + ((height(i, j) - 32768) * sc[2]!) / 256;
    pos[v * 3] = x * S; pos[v * 3 + 1] = -y * S; pos[v * 3 + 2] = z * S;
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = j * W + i, zx = (height(i + 1, j) - height(Math.max(0, i - 1), j)) * sc[2]! / 256, zy = (height(i, j + 1) - height(i, Math.max(0, j - 1))) * sc[2]! / 256;
    const nx = -zx / (2 * sc[0]!), ny = zy / (2 * sc[1]!), l = Math.hypot(nx, ny, 1);
    nor[v * 3] = nx / l; nor[v * 3 + 1] = ny / l; nor[v * 3 + 2] = 1 / l;
  }
  const idx: number[] = [];
  for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) {
    if (!quadVisible(i, j)) continue;
    const v = j * W + i;
    // after mirroring Y the order is counter-clockwise from above
    idx.push(v, v + W, v + 1, v + 1, v + W, v + W + 1);
  }
  // layers
  const layers: Layer[] = [];
  for (let k = 0; k < 32; k++) {
    const raw = props.get(k ? `Layers[${k}]` : 'Layers')?.value as { data?: Uint8Array } | undefined;
    if (!raw?.data) continue;
    let lp: Map<string, UProp>;
    try { lp = readProps(pkg, new UReader(raw.data, pkg.ver, pkg.lic)); } catch { continue; }
    const tRef = propObj(lp, 'Texture');
    if (!tRef) continue;
    const mat = await material(pkg, tRef);
    let alpha: Float32Array | null = null;
    const aRef = propObj(lp, 'AlphaMap'), aHit = aRef ? await resolveObj(pkg, aRef) : null;
    if (aHit) {
      try {
        const am = await readUeTextureMip(aHit.pkg, aHit.exp), img = am.fmt === TEXF.L8 || am.fmt === TEXF.G16 ? null : await decodeUeTexture(aHit.pkg, aHit.exp, resolveObj);
        alpha = new Float32Array(nv);
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          const u = Math.min(am.w - 1, Math.floor((i * am.w) / W)), w = Math.min(am.h - 1, Math.floor((j * am.h) / H));
          alpha[j * W + i] = img ? img.rgba[(w * am.w + u) * 4 + 3]! / 255 : am.fmt === TEXF.L8 ? am.data[w * am.w + u]! / 255 : am.data[(w * am.w + u) * 2 + 1]! / 255;
        }
      } catch { alpha = null; }
    }
    layers.push({ tex: mat.image ?? null, name: mat.name, alpha, us: propNum(lp, 'UScale', 1) || 1, vs: propNum(lp, 'VScale', 1) || 1 });
  }
  if (!layers.length) layers.push({ tex: null, name: '', alpha: null, us: 1, vs: 1 });
  const meshes: Mesh[] = [];
  layers.forEach((L, k) => {
    // overlays with an empty mask are skipped
    if (k > 0 && L.alpha && !L.alpha.some((a) => a > 0.02)) return;
    const uv = new Float32Array(nv * 2), tw = L.tex?.width ?? 256, th = L.tex?.height ?? 256;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const v = j * W + i;
      uv[v * 2] = ((i - W / 2) * sc[0]! + loc[0]!) / (L.us * tw); uv[v * 2 + 1] = ((j - H / 2) * sc[1]! + loc[1]!) / (L.vs * th);
    }
    // an overlay has only the cells where the mask is non-zero
    let tri = idx;
    if (k > 0 && L.alpha) { tri = []; for (let q = 0; q < idx.length; q += 3) if (L.alpha[idx[q]!]! > 0.02 || L.alpha[idx[q + 1]!]! > 0.02 || L.alpha[idx[q + 2]!]! > 0.02) tri.push(idx[q]!, idx[q + 1]!, idx[q + 2]!); }
    if (!tri.length) return;
    meshes.push({
      name: `Ландшафт · ${k === 0 ? 'основа' : 'слой ' + k} · ${L.name.split('.').pop() || '—'}`, texture: L.name, vertexCount: nv, pos, nor, uv, bone: new Float32Array(0), weight: new Float32Array(0),
      indices: Uint32Array.from(tri), skinned: false, ...(L.tex ? { image: L.tex } : { color: [0.4, 0.45, 0.3] }), ...(k > 0 && L.alpha ? { vertexAlpha: L.alpha } : {}),
    } as Mesh);
  });
  info.push(`Ландшафт ${W}×${H} клеток по ${sc[0]}×${sc[1]} uu (${((W * sc[0]!) / 100).toFixed(0)} м), слоёв ${meshes.length}`);
  return meshes;
}

const DT_MESH = 2, DT_BRUSH = 3, DT_STATICMESH = 8;

/** An actor's own properties over its class defaults, with the package each value's object references belong to. */
interface PropView { get(k: string): UProp | undefined; src(k: string): UPackage; num(k: string, d: number): number; vec(k: string, d: number[]): number[] }
function propView(pkg: UPackage, own: Map<string, UProp>, def: { props: Map<string, UProp>; pkgOf: Map<string, UPackage> }): PropView {
  const get = (k: string) => own.get(k) ?? def.props.get(k);
  return {
    get,
    src: (k) => (own.has(k) ? pkg : def.pkgOf.get(k) ?? pkg),
    num: (k, d) => { const v = get(k)?.value; return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : d; },
    vec: (k, d) => propVec(own.has(k) ? own : def.props, k, d),
  };
}

/** BSP polygons as meshes by texture; xf maps a point (game units) before the conversion, flip reverses the winding (mirrored brushes). */
async function bspMeshes(pkg: UPackage, b: ReturnType<typeof bspPolys>, label: string, missing: Set<string>, xf?: (p: number[]) => number[], flip = false): Promise<Mesh[]> {
  const out: Mesh[] = [];
  for (const [ref, g] of b.groups) {
    const mat = await material(pkg, ref);
    if (mat.error) missing.add(mat.name);
    const tw = mat.image?.width ?? 256, th = mat.image?.height ?? 256, n = g.pos.length / 3;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const q = xf ? xf([g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!]) : [g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!];
      pos[i * 3] = q[0]! * S; pos[i * 3 + 1] = -q[1]! * S; pos[i * 3 + 2] = q[2]! * S; uv[i * 2] = g.uv[i * 2]! / tw; uv[i * 2 + 1] = g.uv[i * 2 + 1]! / th;
    }
    const idx = flip ? g.idx.map((_, k, a) => a[k - (k % 3) + [0, 2, 1][k % 3]!]!) : g.idx;
    out.push({
      name: `${label} · ${(mat.name || 'без материала').split('.').pop()}`, texture: mat.name, vertexCount: n, pos, nor: computeNormals(pos, idx), uv,
      bone: new Float32Array(0), weight: new Float32Array(0), indices: n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), skinned: false,
      ...(mat.image ? { image: mat.image } : { color: [0.6, 0.6, 0.62] }), ...(mat.alpha !== 'none' || g.flags & (PF.Masked | PF.Translucent) ? { alphaTest: true } : {}),
    } as Mesh);
  }
  return out;
}

/** Static meshes with the same name (and texture) joined into one. */
function mergeByName(list: Mesh[]): Mesh[] {
  const by = new Map<string, Mesh[]>();
  for (const m of list) { const k = m.name; by.set(k, [...(by.get(k) ?? []), m]); }
  return [...by.values()].map((ms) => {
    if (ms.length === 1) return ms[0]!;
    const n = ms.reduce((a, m) => a + m.vertexCount, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx: number[] = [];
    let o = 0;
    for (const m of ms) { pos.set(m.pos, o * 3); nor.set(m.nor, o * 3); uv.set(m.uv, o * 2); for (const i of m.indices) idx.push(i + o); o += m.vertexCount; }
    return { ...ms[0]!, vertexCount: n, pos, nor, uv, indices: n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx) };
  });
}

/**
 * UE1 movers (doors, lifts, platforms): the BSP of the actor's own Brush model, in brush space, placed as ABrush::ToWorld:
 * Location + PostScale · Rotation · MainScale · (v − PrePivot). FScale = Scale vector, SheerRate, SheerAxis (sheer ignored).
 */
async function ue1Mover(pkg: UPackage, e: UExport, missing: Set<string>): Promise<Mesh[]> {
  const r = await pkg.reader(e);
  skipStateFrame(e, r);
  const props = readProps(pkg, r);
  if (props.get('bHidden')?.value === true) return [];
  const mref = propObj(props, 'Brush'), me = mref > 0 ? pkg.exports[mref - 1] : undefined;
  if (!me || me.className !== 'Model') return [];
  const mr = await pkg.reader(me);
  readProps(pkg, mr);
  const b = bspPolys(pkg.ver < 62 ? await readBspOld(pkg, mr) : readBsp(pkg, mr));
  const loc = propVec(props, 'Location', [0, 0, 0]), pp = propVec(props, 'PrePivot', [0, 0, 0]), ax = rotatorAxes(propVec(props, 'Rotation', [0, 0, 0]));
  const ms = propVec(props, 'MainScale', [1, 1, 1]), ps = propVec(props, 'PostScale', [1, 1, 1]);
  const xf = (v: number[]) => {
    const a = [0, 1, 2].map((k) => (v[k]! - pp[k]!) * ms[k]!), out = [0, 0, 0];
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) out[k] += ax[c]![k]! * a[c]!;
    return out.map((x, k) => x * ps[k]! + loc[k]!);
  };
  const det = ms[0]! * ms[1]! * ms[2]! * ps[0]! * ps[1]! * ps[2]!;
  return bspMeshes(pkg, b, 'двери и лифты', missing, xf, det < 0);
}
/** UE1 map exports that are not actors (old maps keep actors at the top level, without RF_HasStack). */
const UE1_NOT_ACTORS = new Set(['Model', 'Vectors', 'BspNodes', 'BspSurfs', 'Verts', 'Polys', 'Level', 'LevelSummary', 'TextBuffer', 'Texture', 'Palette', 'Sound', 'Music', 'Brush', 'Mover', 'Light', 'PathNode', 'ReachSpec', 'FireTexture', 'WaterTexture', 'WaveTexture', 'WetTexture', 'IceTexture', 'ScriptedTexture', 'Font', 'Class', 'Package']);

/**
 * A UE1 map actor drawn as a mesh: its own properties over the class defaults (System/*.u). DrawType must be DT_Mesh;
 * inventory shows PickupViewMesh (as BecomePickup does); textures: MultiSkins[i], else the mesh's own, else Skin.
 * The mesh is placed at Location + PrePivot, turned by Rotation, scaled by DrawScale, in the frame of AnimSequence/AnimFrame.
 */
async function ue1Actor(pkg: UPackage, e: UExport, B: LevelBuilder, protos: Map<string, { pi: number; parts: Mesh[] } | null>, missing: Set<string>,
  st: { placed: number; total: number; noClass: Set<string> }): Promise<void> {
  if (e.className === 'LevelInfo' || e.className === 'Camera') return;
  let own: Map<string, UProp>;
  try { const r = await pkg.reader(e); skipStateFrame(e, r); own = readProps(pkg, r); } catch { return; }
  if (!own.has('Location') && !own.has('Level')) return;
  const def = await classDefaults(pkg, e.classIndex);
  if (!def.props.size && e.classIndex < 0) { st.noClass.add(e.className); return; }
  const get = (k: string) => own.get(k) ?? def.props.get(k);
  const src = (k: string) => (own.has(k) ? pkg : def.pkgOf.get(k) ?? pkg);
  const num = (k: string, d: number) => { const v = get(k)?.value; return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : d; };
  if ((own.has('DrawType') ? num('DrawType', 1) : num('DrawType', 1)) !== DT_MESH || get('bHidden')?.value === true) return;
  const pv = typeof get('PickupViewMesh')?.value === 'number' && get('PickupViewMesh')!.value ? 'PickupViewMesh' : 'Mesh';
  const meshRef = num(pv, 0);
  if (!meshRef) return;
  st.total++;
  const mpkg = src(pv), hit = await resolveObj(mpkg, meshRef);
  if (!hit || !UE1_MESH_CLASSES.has(hit.exp.className)) { missing.add(mpkg.objPath(meshRef)); return; }
  // textures by index: MultiSkins[i] → the mesh's → Skin
  const skins: Array<{ pkg: UPackage; ref: number } | null> = [];
  for (let i = 0; i < 8; i++) { const k = i ? `MultiSkins[${i}]` : 'MultiSkins'; const v = get(k)?.value; skins.push(typeof v === 'number' && v ? { pkg: src(k), ref: v } : null); }
  const skinV = get('Skin')?.value, skin = typeof skinV === 'number' && skinV ? { pkg: src('Skin'), ref: skinV } : null;
  const seq = pv === 'Mesh' && typeof get('AnimSequence')?.value === 'string' ? (get('AnimSequence')!.value as string) : '', at = num('AnimFrame', 0);
  const key = `${hit.pkg.objPath(hit.pkg.exports.indexOf(hit.exp) + 1)}|${seq}|${at.toFixed(3)}|${skins.map((k) => (k ? k.pkg.objPath(k.ref) : '')).join(',')}|${skin ? skin.pkg.objPath(skin.ref) : ''}`;
  let pr = protos.get(key);
  if (pr === undefined) {
    pr = null;
    try {
      const fp = await ue1FrameParts(hit.pkg, hit.exp, { seq, at }, (ti, meshTex) => skins[ti] ?? (meshTex ? { pkg: hit.pkg, ref: meshTex } : skin ?? { pkg: hit.pkg, ref: 0 }));
      for (const m of fp.missing) missing.add(m);
      if (fp.meshes.length) pr = { pi: B.proto(key, fp.meshes, 'ue1', (p) => `актёры · ${(p.texture || p.name).split('.').pop()}`), parts: fp.meshes };
    } catch { missing.add(hit.exp.name); }
    protos.set(key, pr);
  }
  if (!pr) return;
  const loc = propVec(own, 'Location', [0, 0, 0]), pp = own.has('PrePivot') ? propVec(own, 'PrePivot', [0, 0, 0]) : [0, 0, 0];
  const ds = (pv === 'PickupViewMesh' ? num('PickupViewScale', 0) : 0) || num('DrawScale', 1) || 1;
  const M = actorMatrix([loc[0]! + pp[0]!, loc[1]! + pp[1]!, loc[2]! + pp[2]!], propVec(own, 'Rotation', [0, 0, 0]), [ds, ds, ds]);
  B.place(pr.pi, pr.parts, M, e.name, e.className);
  st.placed++;
}

export async function loadUe2Map(main: VFile): Promise<Model> {
  const raw = new Uint8Array(await main.arrayBuffer());
  const data = isSdc(raw) ? await unpackSdc(raw, main.name) : decodeL2(raw, main.name);
  const pkg = UPackage.fromBytes(data, main.name);
  const info: string[] = [`Карта Unreal Engine 2: ${main.name} (пакет v${pkg.ver}/${pkg.lic})`];
  const ground: Mesh[] = [];
  const B = new LevelBuilder(), protos = new Map<string, { pi: number; parts: Mesh[] } | null>(), missing = new Set<string>();
  let placed = 0, actors = 0, models = 0;
  const movers: Mesh[] = [];
  let moverCount = 0, classPlaced = 0, spawned = 0, npcs = 0;
  const ue1 = pkg.ver <= 69, meshActors = { placed: 0, total: 0, noClass: new Set<string>() };
  /** Puts an actor's mesh (static or a vertex-animation frame) into the level: null — it draws no mesh, false — the mesh was not found. */
  const placeMesh = async (v: PropView, loc: number[], rot: number[], name: string, group: string): Promise<boolean | null> => {
    const smKey = v.num('StaticMesh', 0) ? 'StaticMesh' : '';
    const dt = v.num('DrawType', smKey ? DT_STATICMESH : 0);
    if (dt !== DT_STATICMESH && dt !== DT_MESH) return null;
    const meshKey = dt === DT_STATICMESH ? smKey : 'Mesh', ref = meshKey ? v.num(meshKey, 0) : 0;
    if (!ref) return null;
    const mpkg = v.src(meshKey), skinPkg = v.src('Skins'), skins = objList(skinPkg, v.get('Skins'));
    const key = `${mpkg.objPath(ref)}|${skins.map((k) => skinPkg.objPath(k)).join(',')}`;
    let pr = protos.get(key);
    if (pr === undefined) {
      pr = null;
      const hit = await resolveObj(mpkg, ref);
      if (hit && hit.exp.className === 'StaticMesh' && dt === DT_STATICMESH) {
        try {
          const sm = await staticMeshParts(hit.pkg, hit.exp, skins, skinPkg);
          if (sm.meshes.length) pr = { pi: B.proto(key, sm.meshes, 'sm', (p) => `объекты · ${(p.texture || p.name).split('.').pop()}`), parts: sm.meshes };
        } catch { missing.add(mpkg.objPath(ref)); }
      } else if (hit && UE1_MESH_CLASSES.has(hit.exp.className) && dt === DT_MESH) {
        try {
          const seq = v.get('AnimSequence')?.value;
          const fp = await ue1FrameParts(hit.pkg, hit.exp, { seq: typeof seq === 'string' ? seq : '', at: v.num('AnimFrame', 0) },
            (ti, meshTex) => (skins[ti] ? { pkg: skinPkg, ref: skins[ti]! } : { pkg: hit.pkg, ref: meshTex }));
          for (const m of fp.missing) missing.add(m);
          if (fp.meshes.length) pr = { pi: B.proto(key, fp.meshes, 'ue1', (p) => `актёры · ${(p.texture || p.name).split('.').pop()}`), parts: fp.meshes };
        } catch { missing.add(mpkg.objPath(ref)); }
      } else if (hit && hit.exp.className === 'SkeletalMesh' && dt === DT_MESH) {
        // skeletal actors (vehicles at their factories, decorations, monsters) in the bind pose
        try {
          const ms = await ue2SkeletalStatic(hit.pkg, hit.exp, skins, skinPkg);
          if (ms.length) pr = { pi: B.proto(key, ms, 'skm', (p) => `актёры · ${(p.texture || p.name).split('.').pop()}`), parts: ms };
        } catch { missing.add(mpkg.objPath(ref)); }
      } else missing.add(mpkg.objPath(ref));
      protos.set(key, pr);
    }
    if (!pr) return false;
    const ds = v.num('DrawScale', 1) || 1, d3 = v.vec('DrawScale3D', [1, 1, 1]), pp = v.vec('PrePivot', [0, 0, 0]);
    const M = actorMatrix([loc[0]! + pp[0]!, loc[1]! + pp[1]!, loc[2]! + pp[2]!], rot, [d3[0]! * ds, d3[1]! * ds, d3[2]! * ds]);
    B.place(pr.pi, pr.parts, M, name, /StaticMeshActor$/.test(group) ? (mpkg.objPath(ref).split('.')[0] ?? 'StaticMesh') : group);
    return true;
  };

  /** A Conviction LegoPreset (a reference in the map's package) assembled in the bind pose, one level prototype per preset. */
  const placeLego = async (ref: number, at: number[], rot: number[], name: string, group: string): Promise<boolean> => {
    const key = `lego|${pkg.objPath(ref)}`;
    let pr = protos.get(key);
    if (pr === undefined) {
      const { legoStatic } = await import('./leadlego');
      const ms = await legoStatic(pkg, ref);
      pr = ms?.length ? { pi: B.proto(key, ms, 'skm', (p) => `NPC · ${(p.texture || p.name).split('.').pop()}`), parts: ms } : null;
      if (!pr) missing.add(pkg.objPath(ref));
      protos.set(key, pr);
    }
    if (pr) B.place(pr.pi, pr.parts, actorMatrix(at, rot, [1, 1, 1]), name, group);
    return !!pr;
  };

  for (const e of pkg.exports) {
    const cls = e.className;
    if (ue1 && cls === 'Mover') { try { const mv = await ue1Mover(pkg, e, missing); if (mv.length) { movers.push(...mv); moverCount++; } } catch { /* a broken mover */ } continue; }
    if (ue1 && !UE1_NOT_ACTORS.has(cls)) { await ue1Actor(pkg, e, B, protos, missing, meshActors); continue; }
    if (cls === 'Model') { models++; continue; }
    if (cls !== 'TerrainInfo' && !/StaticMeshActor$/.test(cls) && !(e.flags & 0x02000000)) continue;
    let own: Map<string, UProp>;
    try { own = await actorProps(pkg, e); } catch { continue; }
    if (cls === 'TerrainInfo') { try { ground.push(...(await terrain(pkg, own, info))); } catch (er) { info.push(`Ландшафт: ошибка — ${(er as Error).message}`); } continue; }
    // the actor's values over its class defaults (System/*.u of UT2004: pickups, chargers, weapon bases take their mesh from the class)
    const def = await classDefaults(pkg, e.classIndex);
    const view = propView(pkg, own, def);
    // a StaticMeshActor is drawn unless it hides itself (Chaos Theory class defaults scan to a spurious bHidden)
    if ((/StaticMeshActor$/.test(cls) ? own.get('bHidden') : view.get('bHidden'))?.value === true) {
      // a vehicle factory (Onslaught) is hidden in the game; its Mesh is the vehicle it spawns there
      if (/Factory$/.test(cls) && view.num('Mesh', 0) && (await placeMesh(view, propVec(own, 'Location', [0, 0, 0]), propVec(own, 'Rotation', [0, 0, 0]), e.name, 'техника'))) spawned++;
      continue;
    }
    // brush movers (doors, lifts) as in UE1; static-mesh movers come through as meshes below
    if (/Mover$/.test(cls) && view.num('DrawType', 3) === DT_BRUSH) {
      try { const mv = await ue1Mover(pkg, e, missing); if (mv.length) { movers.push(...mv); moverCount++; } } catch { /* a broken mover */ }
      continue;
    }
    const loc = propVec(own, 'Location', [0, 0, 0]), rot = propVec(own, 'Rotation', [0, 0, 0]);
    // Conviction: the editor's Pitch / Yaw / Roll in degrees override a stale Rotation (Rotation 0, Yaw 90)
    if (pkg.lead) (['Pitch', 'Yaw', 'Roll'] as const).forEach((k, i) => { const v = own.get(k)?.value; if (typeof v === 'number') rot[i] = Math.round((v * 65536) / 360); });
    // Conviction NPCs: the actor's LegoPreset assembled in the bind pose, feet at the bottom of the collision cylinder
    const lego = pkg.lead ? view.num('LegoSytemPreset', 0) : 0;
    if (lego) {
      actors++;
      const h = view.num('CollisionHeight', 0) || view.num('m_PreviousCollisionHeight', 0) || 90;
      if (await placeLego(lego, [loc[0]!, loc[1]!, loc[2]! - h], rot, e.name, 'NPC')) { placed++; classPlaced++; npcs++; }
      continue;
    }
    const ok = await placeMesh(view, loc, rot, e.name, cls);
    if (ok !== null) { actors++; if (ok) { placed++; if (!/StaticMeshActor$/.test(cls)) classPlaced++; } }
    // what a pickup base spawns at run time: PowerUp, or the pickup of WeaponType (xWeaponBase), SpawnHeight above it
    let spawnCls = view.num('PowerUp', 0), spawnPkg = view.src('PowerUp');
    const wt = view.num('WeaponType', 0);
    if (wt) { const wd = await classDefaults(view.src('WeaponType'), wt), pc = wd.props.get('PickupClass')?.value; if (typeof pc === 'number' && pc) { spawnCls = pc; spawnPkg = wd.pkgOf.get('PickupClass') ?? pkg; } }
    if (spawnCls) {
      const pd = await classDefaults(spawnPkg, spawnCls);
      if (pd.props.size && (await placeMesh(propView(spawnPkg, new Map(), pd), [loc[0]!, loc[1]!, loc[2]! + view.num('SpawnHeight', 0)], [0, 0, 0], `${e.name} → ${spawnPkg.objPath(spawnCls).split('.').pop()}`, 'предметы на базах'))) spawned++;
    }
  }
  // Conviction co-op and Deniable Ops: enemies come in waves from spawners (ECoop*Spawner: LegoPreset list, spawn point
  // groups of PatrolPoints); the first wave is placed at its points (one NPC per point, the presets in turn)
  let spawnedNpc = 0;
  if (pkg.lead) {
    const order = (c: string) => (/Hunter/.test(c) ? 0 : /Faceoff/.test(c) ? 1 : 2);
    // one game mode, not all of them laid over each other: Hunter (the main Deniable Ops mode) when the map has it
    let spawners = pkg.exports.map((e, i) => [e, i] as const).filter(([e]) => /^ECoop\w*Spawner$/.test(e.className)).sort((a, b) => order(a[0].className) - order(b[0].className));
    if (spawners.some(([e]) => /Hunter/.test(e.className))) spawners = spawners.filter(([e]) => /Hunter/.test(e.className));
    const taken = new Set<number>();
    for (const [sp] of spawners) {
      let props: Map<string, UProp>;
      try { props = await actorProps(pkg, sp); } catch { continue; }
      const presets = objList(pkg, props.get('m_arrLegoPresets')).filter(Boolean);
      if (!presets.length) continue;
      // the first wave (m_iInitialWaveNb NPCs) over the initial groups' points, one group after another in turn
      const lists: number[][] = [];
      for (const g of objList(pkg, props.get('m_arrInitialSpawnGroups'))) {
        const ge = g > 0 ? pkg.exports[g - 1] : undefined;
        if (!ge) continue;
        try {
          const gp = await actorProps(pkg, ge), points = objList(pkg, gp.get('m_arrSpawnLocations')).filter((x) => x > 0);
          lists.push(points.slice(0, propNum(gp, 'm_iMaxSpawnNPCNumber') || points.length));
        } catch { /* a broken group */ }
      }
      const wave = propNum(props, 'm_iInitialWaveNb') || Infinity;
      let k = 0;
      for (let round = 0; k < wave && lists.some((l) => l.length > round); round++) {
        for (const l of lists) {
          const pt = l[round];
          if (pt === undefined || k >= wave || taken.has(pt)) continue;
          taken.add(pt);
          let pp: Map<string, UProp>;
          try { pp = await actorProps(pkg, pkg.exports[pt - 1]!); } catch { continue; }
          if (!pp.has('Location')) continue;
          const at = propVec(pp, 'Location', [0, 0, 0]), yaw = pp.get('Yaw')?.value;
          const rot = [0, typeof yaw === 'number' ? Math.round((yaw * 65536) / 360) : propVec(pp, 'Rotation', [0, 0, 0])[1]!, 0];
          if (await placeLego(presets[k++ % presets.length]!, [at[0]!, at[1]!, at[2]! - 90], rot, `${sp.name} → ${pkg.exports[pt - 1]!.name}`, 'NPC (точки появления)')) spawnedNpc++;
        }
      }
    }
  }
  if (ue1) {
    info.push(`Актёров с мешами: ${meshActors.placed} из ${meshActors.total} (декорации, предметы, монстры — первый кадр их анимации)`);
    if (moverCount) info.push(`Двери, лифты и платформы (Mover): ${moverCount}`);
    if (meshActors.noClass.size) info.push(`Классы не найдены: ${meshActors.noClass.size} (${[...meshActors.noClass].slice(0, 6).join(', ')}${meshActors.noClass.size > 6 ? '…' : ''}) — откройте «Папку игры» с System/*.u`);
  } else {
    info.push(`Объектов с мешами: ${placed} из ${actors}, разных мешей ${[...protos.values()].filter(Boolean).length}${classPlaced ? `; из них не StaticMeshActor (пикапы, зарядники, базы оружия…): ${classPlaced}` : ''}`);
    if (npcs) info.push(`NPC (пресеты LegoPreset, в позе привязки): ${npcs}`);
    if (spawnedNpc) info.push(`NPC первой волны в точках появления (спаунеры режима Hunter / Deniable Ops): ${spawnedNpc}`);
    if (spawned) info.push(`Предметы на базах и техника на фабриках (появляются при запуске карты): ${spawned}`);
    if (moverCount) info.push(`Двери, лифты и платформы из брашей (Mover): ${moverCount}`);
  }
  if (missing.size) info.push(`Не найдено мешей: ${missing.size} (${[...missing].slice(0, 5).join(', ')}${missing.size > 5 ? '…' : ''}) — откройте «Папку игры» с StaticMeshes`);
  // level BSP: the brush geometry (walls, floors of UE1 and UT2004 maps)
  const bsp: Mesh[] = [];
  // Conviction levels are built from static meshes only (their Model objects are brushes and volumes)
  const mi = models && !pkg.lead ? levelModel(pkg) : -1;
  if (mi >= 0) {
    try {
      const r = await pkg.reader(pkg.exports[mi]!);
      readProps(pkg, r);
      const b = bspPolys(pkg.ver < 62 ? await readBspOld(pkg, r) : readBsp(pkg, r));
      bsp.push(...(await bspMeshes(pkg, b, 'BSP', missing)));
      info.push(`BSP уровня: полигонов ${b.polys}, материалов ${b.groups.size}`);
    } catch (er) { info.push(`BSP уровня: ошибка — ${(er as Error).message}`); }
  }
  const meshes = [...B.build(), ...ground, ...bsp, ...mergeByName(movers)];
  if (!meshes.length) throw new Error(`${main.name}: на карте нет ни ландшафта, ни объектов (нужны пакеты из папки игры)`);
  info.push(`Треугольников: ${Math.round(meshes.reduce((a, m) => a + m.indices.length / 3, 0)).toLocaleString('ru')}`);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: true, cameraYaw: 0, info };
}
