// Unreal Engine 1 vertex-animated meshes (ULodMesh / UMesh, in .u packages; UE2 VertMesh has the same layout): all
// frames of all animations are whole vertex sets; faces refer to wedges (vertex + texel UV), materials to textures.
//   UPrimitive: FBox (25), FSphere (16; 12 before version 62)
//   UMesh: Verts (lazy: packed 11:11:10 bits), Tris (lazy), AnimSeqs (Name, Group, StartFrame, NumFrames, Notifys, Rate),
//     Connects (lazy), FBox, FSphere, VertLinks (lazy), Textures (objects), BoundingBoxes, BoundingSpheres, FrameVerts,
//     AnimFrames, ANDFlags, ORFlags, Scale, Origin, RotOrigin (3 × i32), CurPoly, CurVertex, TextureLOD (66+: array)
//   ULodMesh: CollapsePointThus, FaceLevel, Faces (3 × wedge u16, material u16), CollapseWedgeThus, Wedges (vertex u16,
//     U u8, V u8), Materials (PolyFlags u32, TextureIndex i32), SpecialFaces, ModelVerts, SpecialVerts, MeshScaleMax,
//     LODHysteresis, LODStrength, LODMinVerts, LODMorph, LODZDisplace, LODHysteresis, RemapAnimVerts, OldFrameVerts
// "Lazy" arrays (version > 61) start with the absolute offset of their end.
import { boundsOf, computeNormals, makeIndices } from '@gmvjs/core/geometry';
import type { Mesh, Model, Motion, VertexMotion, VFile } from '@gmvjs/core/types';
import type { LoadContext } from '@gmvjs/core/plugin';
import { readProps, UReader, type UExport, type UPackage, type UProp } from './ue2pkg';
import { rotatorAxes } from './ue2map';

export interface Ue1AnimSeq { name: string; group: string; start: number; frames: number; rate: number }
export interface Ue1Mesh {
  lod: boolean;
  /** Vertices per frame and frame count; positions of all frames (frame-major), in mesh units (×Scale applied). */
  frameVerts: number;
  frames: number;
  verts: Float32Array;
  seqs: Ue1AnimSeq[];
  /** Texture references of the mesh (TextureIndex → object). */
  textures: number[];
  /** Triangles: per corner the frame vertex and texel UV, with a material (texture index, PolyFlags). */
  tris: Array<{ v: [number, number, number]; uv: [number, number, number, number, number, number]; tex: number; flags: number; unit?: boolean }>;
  scale: number[];
  origin: number[];
  rotOrigin: number[];
  /** UV are 0..1 floats (UE2), not bytes (UE1, 0..255). */
  uvUnit?: boolean;
}

const lazy = (r: UReader, pkg: UPackage) => { if (pkg.ver > 61) r.i32(); };

/** Packed vertex: X 11 bits, Y 11 bits, Z 10 bits, signed. */
function unpack(v: number): [number, number, number] {
  return [(v << 21) >> 21, (v << 10) >> 21, v >> 22];
}

export async function readUe1Mesh(pkg: UPackage, e: UExport, r: UReader): Promise<Ue1Mesh> {
  if (pkg.ver > 69) return readVertMesh2(pkg, e, r);
  const lod = e.className !== 'Mesh';
  r.bytes(25 + (pkg.ver < 62 ? 12 : 16));
  lazy(r, pkg);
  const packed = r.arr((x) => x.i32(), 8_000_000);
  lazy(r, pkg);
  const tris = r.arr((x) => { const v = [x.u16(), x.u16(), x.u16()] as [number, number, number]; const uv = [x.u8v(), x.u8v(), x.u8v(), x.u8v(), x.u8v(), x.u8v()] as Ue1Mesh['tris'][0]['uv']; const flags = x.u32(), tex = x.i32(); return { v, uv, tex, flags }; }, 2_000_000);
  const seqs = r.arr((x) => {
    const name = pkg.name(x.idx()), group = pkg.name(x.idx()), start = x.i32(), frames = x.i32();
    x.arr((y) => { y.f32(); y.idx(); }, 4096);
    return { name, group, start, frames, rate: x.f32() };
  }, 65536);
  lazy(r, pkg);
  r.arr((x) => { x.i32(); x.i32(); }, 2_000_000);
  r.bytes(25 + (pkg.ver < 62 ? 12 : 16));
  lazy(r, pkg);
  r.arr((x) => x.i32(), 8_000_000);
  const textures = r.arr((x) => x.idx(), 256);
  r.arr((x) => x.bytes(25), 65536);
  r.arr((x) => x.bytes(pkg.ver < 62 ? 12 : 16), 65536);
  const frameVerts = r.i32(), frames = r.i32();
  r.u32(); r.u32();
  const scale = r.vec(), origin = r.vec(), rotOrigin = [r.i32(), r.i32(), r.i32()];
  r.i32(); r.i32();
  if (frameVerts <= 0 || frames <= 0 || frameVerts * frames > packed.length) throw new Error(`${e.name}: вершины кадров не сходятся (${frameVerts} × ${frames} > ${packed.length})`);
  const verts = transformVerts(packed, frameVerts * frames, scale, origin, rotOrigin);
  const out: Ue1Mesh = { lod, frameVerts, frames, verts, seqs, textures, tris: [], scale, origin, rotOrigin };
  if (!lod) { out.tris = tris; return out; }
  if (pkg.ver === 65) r.f32(); else if (pkg.ver >= 66) r.arr((x) => x.f32(), 256);
  // ULodMesh
  r.arr((x) => x.u16(), 2_000_000);
  r.arr((x) => x.u16(), 2_000_000);
  const faces = r.arr((x) => [x.u16(), x.u16(), x.u16(), x.u16()], 2_000_000);
  r.arr((x) => x.u16(), 2_000_000);
  const wedges = r.arr((x) => [x.u16(), x.u8v(), x.u8v()], 2_000_000);
  const mats = r.arr((x) => [x.u32(), x.i32()], 4096);
  const special = r.arr((x) => [x.u16(), x.u16(), x.u16(), x.u16()], 65536);
  const modelVerts = r.i32(), specialVerts = r.i32();
  // the rest (LOD settings, RemapAnimVerts, OldFrameVerts) is not needed
  const tri = (f: number[]) => {
    const w = [f[0]!, f[1]!, f[2]!].map((i) => wedges[i] ?? [0, 0, 0]);
    const m = mats[f[3]!] ?? [0, 0];
    return { v: [w[0]![0]! + specialVerts, w[1]![0]! + specialVerts, w[2]![0]! + specialVerts] as [number, number, number], uv: [w[0]![1]!, w[0]![2]!, w[1]![1]!, w[1]![2]!, w[2]![1]!, w[2]![2]!] as Ue1Mesh['tris'][0]['uv'], tex: m[1]!, flags: m[0]! };
  };
  out.tris = faces.map(tri);
  void special; void modelVerts;
  return out;
}

/**
 * UE2 VertMesh (UT2004): ULodMesh — Version, VertexCount, Verts (all frames, packed), [Version ≤ 1: FMeshTri2 array],
 * Textures, MeshScale, MeshOrigin, RotOrigin, [Version ≤ 1: u16 array], FaceLevel, Faces, CollapseWedgeThus, Wedges
 * (vertex u16, U V f32), Materials, LOD settings, [3+: impostor], [4+: SkinTesselationFactor]; then UVertMesh —
 * AnimMeshVerts, StreamVersion, Verts2, f150, AnimSeqs ([115+: f28], Name, Groups[], StartFrame, NumFrames, Notifys (Time,
 * Function, notify object), Rate),
 * Normals, VertexCount, FrameCount, bounding boxes and spheres.
 */
function readVertMesh2(pkg: UPackage, e: UExport, r: UReader): Ue1Mesh {
  r.bytes(25 + 16);
  const version = r.i32(), vertexCount = r.i32();
  const packed = r.arr((x) => x.i32(), 8_000_000);
  if (version <= 1) r.arr((x) => x.bytes(6 + 24 + 8), 2_000_000);
  const textures = r.arr((x) => x.idx(), 256);
  const scale = r.vec(), origin = r.vec(), rotOrigin = [r.i32(), r.i32(), r.i32()];
  if (version <= 1) r.arr((x) => x.u16(), 2_000_000);
  r.arr((x) => x.u16(), 2_000_000);
  const faces = r.arr((x) => [x.u16(), x.u16(), x.u16(), x.u16()], 2_000_000);
  r.arr((x) => x.u16(), 2_000_000);
  const wedges = r.arr((x) => [x.u16(), x.f32(), x.f32()], 2_000_000);
  const mats = r.arr((x) => [x.u32(), x.i32()], 4096);
  r.bytes(4 * 6);
  if (version >= 3) { r.i32(); r.idx(); r.bytes(12 + 12 + 12 + 4 + 12); }
  if (version >= 4) r.f32();
  // UVertMesh
  r.arr((x) => x.bytes(32), 8_000_000); r.i32();
  r.arr((x) => x.i32(), 8_000_000);
  r.arr((x) => x.f32(), 8_000_000);
  // sequence: [f28 (115+)], Name, Groups, StartFrame, NumFrames, Notifys (Time, Function, notify object), Rate
  const seqs = r.arr((x) => {
    if (pkg.ver >= 115) x.f32();
    const name = pkg.name(x.idx()), groups = x.arr((y) => pkg.name(y.idx()), 64), start = x.i32(), frames = x.i32();
    x.arr((y) => { y.f32(); y.idx(); y.idx(); }, 4096);
    return { name, group: groups[0] ?? '', start, frames, rate: x.f32() };
  }, 65536);
  r.arr((x) => x.i32(), 8_000_000);
  const frameVerts = r.i32(), frames = r.i32();
  if (frameVerts <= 0 || frames <= 0 || frameVerts * frames > packed.length) throw new Error(`${e.name}: вершины кадров не сходятся (${frameVerts} × ${frames} > ${packed.length}, v${version})`);
  void vertexCount;
  const verts = transformVerts(packed, frameVerts * frames, scale, origin, rotOrigin);
  const tris = faces.map((f) => {
    const w = [f[0]!, f[1]!, f[2]!].map((i) => wedges[i] ?? [0, 0, 0]), m = mats[f[3]!] ?? [0, 0];
    return { v: [w[0]![0]!, w[1]![0]!, w[2]![0]!] as [number, number, number], uv: [w[0]![1]!, w[0]![2]!, w[1]![1]!, w[1]![2]!, w[2]![1]!, w[2]![2]!] as Ue1Mesh['tris'][0]['uv'], tex: m[1]!, flags: m[0]!, unit: true };
  });
  return { lod: true, frameVerts, frames, verts, seqs, textures, tris, scale, origin, rotOrigin, uvUnit: true };
}

/** (v − Origin)·Scale, then turned by RotOrigin into the actor's frame (the source files lie on their side). */
function transformVerts(packed: number[], n: number, scale: number[], origin: number[], rotOrigin: number[]): Float32Array {
  const verts = new Float32Array(n * 3), ax = rotatorAxes(rotOrigin);
  for (let i = 0; i < n; i++) {
    const u = unpack(packed[i]!), p = [0, 1, 2].map((k) => (u[k]! - origin[k]!) * scale[k]!);
    for (let k = 0; k < 3; k++) verts[i * 3 + k] = ax[0]![k]! * p[0]! + ax[1]![k]! * p[1]! + ax[2]![k]! * p[2]!;
  }
  return verts;
}

export const UE1_MESH_CLASSES = new Set(['LodMesh', 'Mesh', 'VertMesh']);

// ---------- model ----------

type FrameMesh = Mesh & { frames: { pos: Float32Array[]; nor: Float32Array[] } };
const S = 0.01;
const PF_INVISIBLE = 0x1, PF_MASKED = 0x2, PF_TRANSLUCENT = 0x4, PF_MODULATED = 0x40;

/** Animate the frame meshes: interpolation between neighbouring frames of the sequence. */
function animate(meshes: FrameMesh[]) {
  return (motion: Motion | null, t: number, loop: boolean) => {
    const m = motion && motion.kind === 'vertex' ? motion : null;
    let f0 = 0, f1 = 0, a = 0;
    if (m) {
      const n = m.count;
      let fr = t * m.fps;
      fr = loop ? ((fr % n) + n) % n : Math.min(Math.max(fr, 0), n - 1);
      const i = Math.floor(fr);
      a = fr - i; f0 = m.start + i; f1 = m.start + (loop ? (i + 1) % n : Math.min(i + 1, n - 1));
    }
    for (const ms of meshes)
      for (const [dst, src] of [[ms.pos, ms.frames.pos], [ms.nor, ms.frames.nor]] as const) {
        const A = src[f0] ?? src[0]!, B = src[f1] ?? A;
        for (let k = 0; k < dst.length; k++) dst[k] = A[k]! + (B[k]! - A[k]!) * a;
      }
  };
}

const meshCache = new WeakMap<UPackage, Map<UExport, Promise<Ue1Mesh>>>();

/**
 * One frame of a vertex-animated mesh as plain geometry (map actors: decorations, pickups, monsters).
 * skin(textureIndex, meshTexture) picks the texture: the actor's MultiSkins / Skin over the mesh's own.
 */
export async function ue1FrameParts(pkg: UPackage, e: UExport, pose: { seq?: string; at?: number }, skin: (ti: number, meshTex: number) => { pkg: UPackage; ref: number }): Promise<{ meshes: Mesh[]; missing: string[] }> {
  const { material } = await import('./ue2mesh');
  let c = meshCache.get(pkg);
  if (!c) meshCache.set(pkg, (c = new Map()));
  let mp = c.get(e);
  if (!mp) { mp = pkg.reader(e).then((r) => { readProps(pkg, r); return readUe1Mesh(pkg, e, r); }); c.set(e, mp); }
  const m = await mp, sq = pose.seq ? m.seqs.find((q) => q.name.toLowerCase() === pose.seq!.toLowerCase()) : undefined;
  const frame = sq ? sq.start + Math.min(sq.frames - 1, Math.max(0, Math.floor((pose.at ?? 0) * sq.frames))) : 0;
  const f = Math.min(Math.max(0, frame), m.frames - 1), base = f * m.frameVerts;
  const groups = new Map<number, Ue1Mesh['tris']>();
  for (const t of m.tris) {
    if (t.flags & PF_INVISIBLE) continue;
    let g = groups.get(t.tex);
    if (!g) groups.set(t.tex, (g = []));
    g.push(t);
  }
  const meshes: Mesh[] = [], missing: string[] = [];
  for (const [ti, tris] of [...groups].sort((a, b) => a[0] - b[0])) {
    const sk = skin(ti, m.textures[ti] ?? 0), mat = await material(sk.pkg, sk.ref);
    if (mat.error) missing.push(mat.name);
    const n = tris.length * 3, uvs = m.uvUnit ? 1 : 255, uv = new Float32Array(n * 2), pos = new Float32Array(n * 3), idx: number[] = [];
    tris.forEach((t, k) => {
      for (let cc = 0; cc < 3; cc++) {
        uv[(k * 3 + cc) * 2] = t.uv[cc * 2]! / uvs; uv[(k * 3 + cc) * 2 + 1] = t.uv[cc * 2 + 1]! / uvs;
        const v = (base + Math.min(t.v[cc]!, m.frameVerts - 1)) * 3, o = (k * 3 + cc) * 3;
        pos[o] = m.verts[v]! * S; pos[o + 1] = -m.verts[v + 1]! * S; pos[o + 2] = m.verts[v + 2]! * S;
      }
      idx.push(k * 3, k * 3 + 2, k * 3 + 1);
    });
    const flags = tris[0]!.flags;
    meshes.push({
      name: `${e.name} · ${mat.name ? mat.name.split('.').pop() : 'без текстуры'}`, texture: mat.name, vertexCount: n, pos, nor: computeNormals(pos, idx), uv,
      bone: new Float32Array(0), weight: new Float32Array(0), indices: makeIndices(n, idx), skinned: false,
      ...(mat.image ? { image: mat.image } : {}), ...(flags & (PF_MASKED | PF_TRANSLUCENT | PF_MODULATED) || mat.alpha !== 'none' ? { alphaTest: true } : {}),
    });
  }
  return { meshes, missing };
}

export async function loadUe1Mesh(main: VFile, ctx?: LoadContext): Promise<Model> {
  const { ue2PackageOf } = await import('./ue2archive');
  const { material } = await import('./ue2mesh');
  const pkg = ue2PackageOf(main.archive);
  if (!pkg) throw new Error('Меш Unreal Engine 1 открывается из пакета (.u): откройте пакет или «Папку игры»');
  const { exp: ei } = JSON.parse(new TextDecoder().decode(new Uint8Array(await main.arrayBuffer()))) as { exp: number };
  const e = pkg.exports[ei];
  if (!e) throw new Error('Объект не найден в пакете');
  const r = await pkg.reader(e);
  readProps(pkg, r);
  const m = await readUe1Mesh(pkg, e, r);
  // by texture: corners become own vertices (UV per corner), positions per frame
  const groups = new Map<number, Ue1Mesh['tris']>();
  for (const t of m.tris) {
    if (t.flags & PF_INVISIBLE) continue;
    let g = groups.get(t.tex);
    if (!g) groups.set(t.tex, (g = []));
    g.push(t);
  }
  // skins from the classes that draw this mesh (Skin, MultiSkins): needed when the mesh leaves textures to the class
  const { meshUsers } = await import('./ue1class');
  const { findMaterialByName, findMaterialMatching } = await import('./ue2archive');
  const skinned = (u: { props: Map<string, UProp> }) => u.props.has('Skin') || u.props.has('DefaultSkinName') || [...u.props.keys()].some((k) => k.startsWith('MultiSkins'));
  const users = (await meshUsers(pkg, e).catch(() => [])).filter(skinned);
  const want = ctx?.options?.cls, user = users.find((u) => u.name === want) ?? (want === 'none' ? undefined : m.textures.some((t) => !t) || !m.textures.length ? users[0] : undefined);
  const skinOf = (ti: number): { pkg: UPackage; ref: number } | null => {
    if (!user) return null;
    const k = ti ? `MultiSkins[${ti}]` : 'MultiSkins', v = user.props.get(k)?.value;
    if (typeof v === 'number' && v) return { pkg: user.pkgOf.get(k) ?? user.pkg, ref: v };
    // UT99 players (TournamentPlayer.SetMultiSkin): MultiSkins[i] = DefaultSkinName + (i + 1), the face element with a face name
    // appended (CommandoSkins.cmdo → cmdo1, cmdo2Blake, cmdo3, cmdo4); team elements keep their neutral texture
    const dsn = user.props.get('DefaultSkinName')?.value;
    if (typeof dsn === 'string' && dsn) {
      const item = dsn.split('.').pop()!.toLowerCase(), face = user.props.get('FaceSkin')?.value;
      if (typeof face === 'number' && face === ti) { const f = findMaterialMatching(new RegExp(`^${item}${ti + 1}[a-z]+$`, 'i')); if (f) return f; }
      const t = findMaterialByName(`${item}${ti + 1}`);
      if (t) return t;
    }
    return null;
  };
  const meshes: FrameMesh[] = [], missing: string[] = [];
  for (const [ti, tris] of [...groups].sort((a, b) => a[0] - b[0])) {
    const own = m.textures[ti] ?? 0, sv = user?.props.get('Skin')?.value;
    const pick = skinOf(ti) ?? (own ? { pkg, ref: own } : typeof sv === 'number' && sv && user ? { pkg: user.pkgOf.get('Skin') ?? user.pkg, ref: sv } : { pkg, ref: 0 });
    const ref = pick.ref, mat = await material(pick.pkg, ref);
    if (mat.error || !ref) missing.push(ref ? `${mat.name}: ${mat.error}` : `текстура ${ti} (задаётся классом)`);
    const n = tris.length * 3, uvs = m.uvUnit ? 1 : 255;
    const uv = new Float32Array(n * 2), idx: number[] = [];
    tris.forEach((t, k) => {
      for (let c = 0; c < 3; c++) { uv[(k * 3 + c) * 2] = t.uv[c * 2]! / uvs; uv[(k * 3 + c) * 2 + 1] = t.uv[c * 2 + 1]! / uvs; }
      idx.push(k * 3, k * 3 + 2, k * 3 + 1);
    });
    const framePos: Float32Array[] = [];
    for (let f = 0; f < m.frames; f++) {
      const P = new Float32Array(n * 3), base = f * m.frameVerts;
      tris.forEach((t, k) => {
        for (let c = 0; c < 3; c++) {
          const v = (base + Math.min(t.v[c]!, m.frameVerts - 1)) * 3, o = (k * 3 + c) * 3;
          P[o] = m.verts[v]! * S; P[o + 1] = -m.verts[v + 1]! * S; P[o + 2] = m.verts[v + 2]! * S;
        }
      });
      framePos.push(P);
    }
    const nors = framePos.map((p) => computeNormals(p, idx));
    const flags = tris[0]!.flags;
    meshes.push({
      name: `${ti} · ${mat.name ? mat.name.split('.').pop() : 'без текстуры'}`, texture: mat.name, shader: '', vertexCount: n,
      pos: Float32Array.from(framePos[0]!), nor: Float32Array.from(nors[0]!), uv, bone: new Float32Array(n * 4), weight: new Float32Array(n * 4),
      indices: makeIndices(n, idx), skinned: false, dynamic: true, frames: { pos: framePos, nor: nors },
      ...(mat.image ? { image: mat.image } : {}), ...(flags & (PF_MASKED | PF_TRANSLUCENT | PF_MODULATED) || mat.alpha !== 'none' ? { alphaTest: true } : {}),
    } as FrameMesh);
  }
  if (!meshes.length) throw new Error(`${e.name}: в модели нет видимых граней`);
  const motions: VertexMotion[] = m.seqs.filter((s) => s.frames > 0 && s.start + s.frames <= m.frames && !(s.name.toLowerCase() === 'all' && m.seqs.length > 2))
    .map((s) => ({ kind: 'vertex', name: s.group && s.group !== 'None' ? `${s.name} (${s.group})` : s.name, start: s.start, count: s.frames, fps: s.rate || 30, duration: s.frames / (s.rate || 30), frames: s.frames }));
  const info = [`Unreal Engine 1 ${e.className}: ${pkg.objPath(ei + 1)} (пакет v${pkg.ver})`, `Вершин в кадре ${m.frameVerts}, кадров ${m.frames}, треугольников ${m.tris.length}, анимаций ${motions.length}`];
  if (missing.length) info.push(`Без текстуры: ${[...new Set(missing)].join('; ')}`);
  if (user) info.push(`Скины класса ${user.name}`);
  const options = users.length ? [{ id: 'cls', label: 'Скины класса', value: user?.name ?? 'none', values: [{ id: 'none', label: 'текстуры меша' }, ...users.map((u) => ({ id: u.name, label: u.name }))] }] : undefined;
  return { ...(options ? { options } : {}), meshes, skeleton: null, motions, bounds: boundsOf(meshes), flipZ: false, defaultZUp: true, cameraYaw: Math.PI / 2, info, animate: animate(meshes) };
}
