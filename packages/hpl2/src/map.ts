// HPL2 levels (.map, XML; cWorldLoaderHplMap): Level > MapData > MapContents with
//   FileIndex_StaticObjects / FileIndex_Entities / FileIndex_Decals (<File Id Path>),
//   StaticObjects > StaticObject (FileIndex, WorldPos, Rotation — Euler XYZ radians, Scale),
//   Entities > Entity (.ent → ModelData > Mesh Filename), Primitives > Plane, Decals > Decal > DecalMesh (world-space vertices).
// World matrix = T(WorldPos) · Rz · Ry · Rx · S (cMath::MatrixRotate(…, eEulerRotationOrder_XYZ) × MatrixScale).
// Meshes: .msh next to the .dae (what the game loads), otherwise the .dae itself (static Collada).
import { parseCollada } from '@gmvjs/collada';
import { boundsOf, computeNormals, makeIndices } from '@gmvjs/core/geometry';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Mesh, Model, VFile } from '@gmvjs/core/types';
import { GameFiles, fileBase, setExt } from './files';
import { mshMeshes } from './model';
import { readMsh } from './msh';
import { at, nums, vec, xmlAll, xmlFirst, type XEl } from './xml';

/** Column-major T · Rz · Ry · Rx · S. */
export function hplMatrix(pos: number[], rot: number[], scale: number[]): number[] {
  const [cx, sx] = [Math.cos(rot[0]!), Math.sin(rot[0]!)], [cy, sy] = [Math.cos(rot[1]!), Math.sin(rot[1]!)], [cz, sz] = [Math.cos(rot[2]!), Math.sin(rot[2]!)];
  // R = Rz·Ry·Rx (rows)
  const R = [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ];
  const M = new Array<number>(16).fill(0);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) M[c * 4 + r] = R[r]![c]! * scale[c]!;
  M[12] = pos[0]!; M[13] = pos[1]!; M[14] = pos[2]!; M[15] = 1;
  return M;
}

const plain = (m: Mesh): Mesh => ({ ...m, skinned: false, bone: new Float32Array(m.vertexCount * 4), weight: (() => { const w = new Float32Array(m.vertexCount * 4); for (let i = 0; i < m.vertexCount; i++) w[i * 4] = 1; return w; })() });

/** Model parts of a mesh file (.dae path from the map/entity): .msh if present, otherwise the Collada file. */
export async function meshFileParts(files: GameFiles, path: string, label: string): Promise<Mesh[] | null> {
  const msh = await files.read(setExt(path, 'msh'));
  if (msh) {
    try { return (await mshMeshes(readMsh(msh.u8), { files, label, skin: false, colliders: false })).map(plain); } catch { /* fall through to .dae */ }
  }
  const dae = await files.text(setExt(path, 'dae'));
  if (!dae) return null;
  const scene = parseCollada(dae.text);
  const out: Mesh[] = [];
  for (const m of scene.meshes) {
    const mat = m.material ? await files.mat(fileBase(m.material).replace(/-material$/, '')) : null;
    const tex = mat?.diffuse || m.texture;
    out.push({ ...m, name: `${label} · ${m.nodeName}`, texture: tex, ...(mat?.normal ? { normalMap: mat.normal } : {}), ...(mat?.alpha ? { alphaTest: true } : {}), ...(mat?.hide ? { defaultHidden: true } : {}) });
  }
  return out;
}

/** The mesh file of an HPL2 .ent (ModelData > Mesh Filename). */
export const entMeshFile = (xml: string): string => at(xmlFirst(xml, 'Mesh'), 'Filename') ?? '';

function fileIndex(xml: string, tag: string): Map<string, string> {
  const m = new Map<string, string>();
  const sec = xmlFirst(xml, tag);
  if (sec) for (const f of xmlAll(sec.body, 'File')) m.set(at(f, 'Id') ?? '', (at(f, 'Path') ?? '').replace(/\\/g, '/'));
  return m;
}

/** HPL plane primitive (cMeshCreator::CreatePlane): corners re-ordered around the centre, relative to the "first" corner, normal +Y. */
export function planeMesh(e: XEl, name: string, texture: string): Mesh | null {
  const c1 = vec(at(e, 'StartCorner'), [0, 0, 0]), c2 = vec(at(e, 'EndCorner'), [0, 0, 0]);
  const uvs = [1, 2, 3, 4].map((i) => vec(at(e, `Corner${i}UV`), [0, 0]));
  const d = [c2[0]! - c1[0]!, c2[1]! - c1[1]!, c2[2]! - c1[2]!];
  const axes = [0, 1, 2].filter((i) => d[i] !== 0), normalAxis = [0, 1, 2].find((i) => d[i] === 0);
  if (axes.length !== 2 || normalAxis === undefined) return null;
  const [i1, i2] = axes as [number, number];
  const tmp: number[][] = [c1, c2, [0, 0, 0], [0, 0, 0]];
  for (let i = 2; i < 4; i++) { tmp[i]![normalAxis] = tmp[0]![normalAxis]!; tmp[i]![i1] = tmp[i - 2]![i1]!; tmp[i]![i2] = tmp[3 - i]![i2]!; }
  const center = [0, 1, 2].map((k) => (c1[k]! + c2[k]!) / 2);
  const coords: number[][] = [];
  for (const t of tmp) {
    const a = t[i1]! - center[i1]!, b = t[i2]! - center[i2]!;
    coords[a <= 0 ? (b > 0 ? 0 : 1) : (b > 0 ? 3 : 2)] = t;
  }
  const first = coords[1];
  if (!first || coords.length < 4 || coords.some((x) => !x)) return null;
  const pos = new Float32Array(12), nor = new Float32Array(12), uv = new Float32Array(8);
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = coords[i]![k]! - first[k]!;
    nor[i * 3 + 1] = 1;
    uv[i * 2] = uvs[i]![0]!; uv[i * 2 + 1] = uvs[i]![1]!;
  }
  const weight = new Float32Array(16); weight[0] = weight[4] = weight[8] = weight[12] = 1;
  return { name, texture, vertexCount: 4, pos, nor, uv, bone: new Float32Array(16), weight, indices: Uint16Array.from([0, 1, 2, 2, 3, 0]), skinned: false };
}

/** Decal mesh: world-space positions (4 floats), normals, texture coordinates (2–3 floats), indices. */
export function decalMesh(e: XEl, name: string, texture: string): Mesh | null {
  const dm = xmlFirst(e.body, 'DecalMesh');
  if (!dm) return null;
  const n = +(at(dm, 'NumVerts') ?? 0);
  const P = nums(at(xmlFirst(dm.body, 'Positions'), 'Array')), N = nums(at(xmlFirst(dm.body, 'Normals'), 'Array'));
  const T = nums(at(xmlFirst(dm.body, 'TexCoords'), 'Array')), I = nums(at(xmlFirst(dm.body, 'Indices'), 'Array'));
  if (!n || P.length < n * 3 || !I.length) return null;
  const ps = Math.round(P.length / n), ns = Math.round(N.length / n), ts = Math.round(T.length / n);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = P[i * ps + k]!; if (ns >= 3) nor[i * 3 + k] = N[i * ns + k]!; }
    if (ts >= 2) { uv[i * 2] = T[i * ts]!; uv[i * 2 + 1] = T[i * ts + 1]!; }
  }
  const idx = I.filter((v) => v >= 0 && v < n);
  const weight = new Float32Array(n * 4); for (let i = 0; i < n; i++) weight[i * 4] = 1;
  return { name, texture, vertexCount: n, pos, nor: ns >= 3 ? nor : computeNormals(pos, idx), uv, bone: new Float32Array(n * 4), weight, indices: makeIndices(n, idx), skinned: false, alphaTest: true };
}

function transformMesh(m: Mesh, M: number[]): Mesh {
  const pos = new Float32Array(m.pos.length), nor = new Float32Array(m.nor.length);
  for (let i = 0; i < m.vertexCount; i++) {
    const x = m.pos[i * 3]!, y = m.pos[i * 3 + 1]!, z = m.pos[i * 3 + 2]!;
    pos[i * 3] = M[0]! * x + M[4]! * y + M[8]! * z + M[12]!; pos[i * 3 + 1] = M[1]! * x + M[5]! * y + M[9]! * z + M[13]!; pos[i * 3 + 2] = M[2]! * x + M[6]! * y + M[10]! * z + M[14]!;
    const a = m.nor[i * 3]!, b = m.nor[i * 3 + 1]!, c = m.nor[i * 3 + 2]!;
    const nx = M[0]! * a + M[4]! * b + M[8]! * c, ny = M[1]! * a + M[5]! * b + M[9]! * c, nz = M[2]! * a + M[6]! * b + M[10]! * c, l = Math.hypot(nx, ny, nz) || 1;
    nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
  }
  return { ...m, pos, nor };
}

export async function loadMap(main: VFile, ctx: LoadContext): Promise<Model> {
  const xml = new TextDecoder().decode(await main.arrayBuffer());
  const contents = xmlFirst(xml, 'MapContents')?.body ?? xml;
  const files = new GameFiles(ctx);
  const statics = fileIndex(contents, 'FileIndex_StaticObjects'), ents = fileIndex(contents, 'FileIndex_Entities'), decals = fileIndex(contents, 'FileIndex_Decals');
  const B = new LevelBuilder();
  const protos = new Map<string, Array<{ pi: number; parts: Mesh[] }>>();
  const missing = new Set<string>();
  // a model gives up to two prototypes: visible parts and effects hidden by default (additive/multiplicative decals)
  const proto = async (key: string, load: () => Promise<Mesh[] | null>, kind: string) => {
    let p = protos.get(key);
    if (p === undefined) {
      const all = await load();
      if (!all) missing.add(key);
      const label = (q: Mesh) => `${fileBase(key)} · ${q.material ? fileBase(q.material) : q.texture}`;
      p = [false, true].flatMap((hidden) => {
        const parts = (all ?? []).filter((m) => !!m.defaultHidden === hidden);
        return parts.length ? [{ pi: B.proto(key + (hidden ? '#fx' : ''), parts, hidden ? kind + '-fx' : kind, label, hidden), parts }] : [];
      });
      protos.set(key, p);
    }
    return p;
  };
  const transform = (e: XEl) => hplMatrix(vec(at(e, 'WorldPos'), [0, 0, 0]), vec(at(e, 'Rotation'), [0, 0, 0]), vec(at(e, 'Scale'), [1, 1, 1]));

  let nStatic = 0, nEnt = 0, placed = 0;
  const so = xmlFirst(contents, 'StaticObjects');
  for (const e of so ? xmlAll(so.body, 'StaticObject') : []) {
    nStatic++;
    const path = statics.get(at(e, 'FileIndex') ?? '');
    if (!path) continue;
    const p = await proto(path, () => meshFileParts(files, path, fileBase(path)), 'static');
    for (const q of p) B.place(q.pi, q.parts, transform(e), at(e, 'Name') ?? fileBase(path), 'static');
    if (p.length) placed++;
  }
  const en = xmlFirst(contents, 'Entities');
  for (const e of en ? xmlAll(en.body, 'Entity') : []) {
    nEnt++;
    const path = ents.get(at(e, 'FileIndex') ?? '');
    if (!path) continue;
    const p = await proto(path, async () => {
      const ent = await files.text(path);
      const mesh = ent ? entMeshFile(ent.text) : '';
      return mesh ? meshFileParts(files, mesh, fileBase(path)) : null;
    }, 'entity');
    for (const q of p) B.place(q.pi, q.parts, transform(e), at(e, 'Name') ?? fileBase(path), 'entity');
    if (p.length) placed++;
  }
  const meshes: Mesh[] = [];
  const prim = xmlFirst(contents, 'Primitives');
  let nPlanes = 0;
  for (const e of prim ? xmlAll(prim.body, 'Plane') : []) {
    const matPath = at(e, 'Material') ?? '', mat = matPath ? await files.mat(matPath) : null;
    const m = planeMesh(e, at(e, 'Name') ?? 'Plane', mat?.diffuse || matPath.replace(/\.mat$/i, ''));
    if (!m) continue;
    m.material = matPath;
    if (mat?.normal) m.normalMap = mat.normal;
    if (mat?.alpha) m.alphaTest = true;
    if (mat?.hide) m.defaultHidden = true;
    meshes.push(transformMesh(m, transform(e)));
    nPlanes++;
  }
  const dc = xmlFirst(contents, 'Decals');
  let nDecals = 0;
  for (const e of dc ? xmlAll(dc.body, 'Decal') : []) {
    const matPath = decals.get(at(e, 'MaterialIndex') ?? '') ?? '', mat = matPath ? await files.mat(matPath) : null;
    const m = decalMesh(e, at(e, 'Name') ?? 'Decal', mat?.diffuse || matPath.replace(/\.mat$/i, ''));
    if (!m) continue;
    m.material = matPath;
    if (mat?.hide) m.defaultHidden = true;
    meshes.push(m);
    nDecals++;
  }
  meshes.push(...B.build());
  if (!meshes.length) throw new Error(`${main.name}: в уровне не найдено геометрии — откройте «Папку игры…» (папка Amnesia с static_objects и entities)`);
  const info = [
    `HPL2 map · ${main.name}`,
    `сеток: ${meshes.length}, треугольников: ${Math.round(meshes.reduce((s, m) => s + m.indices.length / 3, 0))}`,
    `статических объектов: ${nStatic}, сущностей: ${nEnt}, размещено: ${placed}, плоскостей: ${nPlanes}, декалей: ${nDecals}`,
  ];
  if (missing.size) info.push(`не найдено файлов: ${missing.size} (${[...missing].slice(0, 3).map(fileBase).join(', ')}${missing.size > 3 ? '…' : ''})`);
  const vis = meshes.filter((m) => !m.defaultHidden);
  return { meshes, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info };
}

/** A single .ent: its mesh with skeleton/animations when it is an .msh. */
export async function entTarget(main: VFile): Promise<string> {
  return entMeshFile(new TextDecoder().decode(await main.arrayBuffer()));
}
