// Unreal Engine 3 StaticMesh (UT3, version 512): Bounds, BodySetup, kDOP tree, InternalVersion, LODs. A LOD has its
// sections (material, first index, face count), a position stream, a UV stream (packed tangent basis, colour before
// version 615, float or half UVs), a shadow-volume stream (before 686), indices, wireframe indices and edges.
import { boundsOf, computeNormals } from '@gmvjs/core/geometry';
import type { DecodedImage, Mesh, Model, VFile } from '@gmvjs/core/types';
import { objectBody, Reader3, skipBulk, type Export3, type UPackage3 } from './ue3pkg';
import { decodeTexture3, materialBlend3, materialTexture3 } from './ue3tex';

const S = 0.01;

/** Half float. */
function half(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

export interface Ue3Section { mat: number; first: number; faces: number }
export interface Ue3SmLod { sections: Ue3Section[]; pos: Float32Array; uv: Float32Array; indices: Uint16Array }

export function readStaticMesh3(pkg: UPackage3, r: Reader3): Ue3SmLod[] {
  r.skip(28); // Bounds: Origin, BoxExtent, SphereRadius
  r.i32(); // BodySetup
  r.bulk(); r.bulk(); // kDOP nodes and triangles
  const internal = r.i32();
  if (internal >= 17 && pkg.ver < 593) r.arr((x) => x.fname(), 4096);
  // LOD 0 is what is shown: a later LOD that does not parse (a game-specific field) does not spoil the mesh
  const n = r.i32(), lods: Ue3SmLod[] = [];
  for (let i = 0; i < n && i < 32; i++) {
    try { lods.push(readLod(pkg, r)); } catch (err) { if (!i) throw err; break; }
  }
  return lods;
}

function readLod(pkg: UPackage3, r: Reader3): Ue3SmLod {
  const le = pkg.le;
  skipBulk(r);
  const sections = r.arr((x) => {
    const mat = x.i32(); x.i32(); x.i32();
    if (pkg.ver >= 473) x.i32();
    const first = x.i32(), faces = x.i32(); x.i32(); x.i32();
    if (pkg.ver >= 492) x.i32();
    if (pkg.ver >= 514) x.arr((y) => { y.i32(); y.i32(); }, 65536);
    if (pkg.ver >= 618 && x.u8v()) throw new Error('StaticMesh: данные PS3 не поддерживаются');
    return { mat, first, faces };
  }, 4096);
  r.i32(); r.i32();
  const vb = r.bulk(), np = vb.count, pos = new Float32Array(np * 3), vdv = new DataView(vb.data.buffer, vb.data.byteOffset, vb.data.byteLength);
  for (let i = 0; i < np; i++) { pos[i * 3] = vdv.getFloat32(i * vb.size, le) * S; pos[i * 3 + 1] = -vdv.getFloat32(i * vb.size + 4, le) * S; pos[i * 3 + 2] = vdv.getFloat32(i * vb.size + 8, le) * S; }
  const nTex = r.i32(); r.i32(); r.i32();
  const full = pkg.ver >= 474 ? r.i32() !== 0 : true;
  const ub = r.bulk(), udv = new DataView(ub.data.buffer, ub.data.byteOffset, ub.data.byteLength);
  // UV0 sits after the tangent basis (and colour): at the end of the item minus all UV sets
  const uvOff = ub.size - Math.max(1, nTex) * (full ? 8 : 4), uv = new Float32Array(np * 2);
  for (let i = 0; i < Math.min(np, ub.count); i++) {
    const o = i * ub.size + uvOff;
    uv[i * 2] = full ? udv.getFloat32(o, le) : half(udv.getUint16(o, le));
    uv[i * 2 + 1] = full ? udv.getFloat32(o + 4, le) : half(udv.getUint16(o + 2, le));
  }
  if (pkg.ver >= 615) { r.i32(); const n = r.i32(); if (n) r.bulk(); }
  if (pkg.ver < 686) { r.i32(); r.i32(); r.bulk(); }
  r.i32();
  const ib = r.bulk();
  const indices = new Uint16Array(ib.count);
  const idv = new DataView(ib.data.buffer, ib.data.byteOffset, ib.data.byteLength);
  for (let i = 0; i < ib.count; i++) indices[i] = idv.getUint16(i * 2, le);
  // wireframe indices, edges (before 686), ShadowTriangleDoubleSided (bytes)
  r.bulk();
  if (pkg.ver < 686) r.bulk();
  r.skip(r.i32());
  return { sections, pos, uv, indices };
}

const texCache = new WeakMap<UPackage3, Map<number, Promise<{ image?: DecodedImage; name: string; error?: string; blend?: string }>>>();

/** Material → its diffuse texture as an image (cached per package object). */
export function materialImage3(pkg: UPackage3, ref: number): Promise<{ image?: DecodedImage; name: string; error?: string; blend?: string }> {
  let m = texCache.get(pkg);
  if (!m) texCache.set(pkg, (m = new Map()));
  let v = m.get(ref);
  if (!v) {
    v = (async () => {
      const name = ref ? pkg.objPath(ref) : '';
      if (!ref) return { name };
      const blend = await materialBlend3(pkg, ref).catch(() => 'BLEND_Opaque');
      try {
        const t = await materialTexture3(pkg, ref);
        if (!t) return { name, blend, error: 'текстура материала не найдена (пакет не открыт?)' };
        const img = await decodeTexture3(t.pkg, t.exp);
        return { name, blend, image: { ...img, name: t.exp.name } };
      } catch (e) { return { name, error: (e as Error).message }; }
    })();
    m.set(ref, v);
  }
  return v;
}

/** StaticMesh meshes (LOD 0) in viewer space, one per section. */
export async function staticMeshParts3(pkg: UPackage3, e: Export3, materials?: number[]): Promise<{ meshes: Mesh[]; missing: string[]; tris: number; verts: number }> {
  const r = await pkg.reader(e);
  const props = objectBody(r, e);
  void props;
  const lods = readStaticMesh3(pkg, r), lod = lods[0];
  const meshes: Mesh[] = [], missing: string[] = [];
  if (!lod) return { meshes, missing, tris: 0, verts: 0 };
  for (let s = 0; s < lod.sections.length; s++) {
    const sec = lod.sections[s]!, matRef = materials?.[s] || sec.mat, mat = await materialImage3(pkg, matRef);
    if (mat.error) missing.push(`${mat.name}: ${mat.error}`);
    const remap = new Map<number, number>(), P: number[] = [], U: number[] = [], I: number[] = [];
    for (let k = 0; k < sec.faces * 3; k++) {
      const v = lod.indices[sec.first + k];
      if (v === undefined || v * 3 >= lod.pos.length) continue;
      let o = remap.get(v);
      if (o === undefined) { o = P.length / 3; remap.set(v, o); P.push(lod.pos[v * 3]!, lod.pos[v * 3 + 1]!, lod.pos[v * 3 + 2]!); U.push(lod.uv[v * 2]!, lod.uv[v * 2 + 1]!); }
      I.push(o);
    }
    if (!I.length) continue;
    const nv = P.length / 3, pos = Float32Array.from(P);
    meshes.push({
      name: `${s} · ${mat.name ? mat.name.split('.').pop() : 'без материала'}`, texture: mat.image?.name ?? mat.name, shader: '', vertexCount: nv, pos, nor: computeNormals(pos, I), uv: Float32Array.from(U),
      bone: new Float32Array(nv * 4), weight: new Float32Array(nv * 4).map((_, k) => (k % 4 === 0 ? 1 : 0)), indices: nv > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), skinned: false,
      ...(mat.image ? { image: mat.image } : {}),
      // light shafts, fog cards, glows: no additive blending in the viewer, so hidden by default; masked → alpha test
      ...(mat.blend === 'BLEND_Masked' ? { alphaTest: true } : mat.blend && mat.blend !== 'BLEND_Opaque' ? { defaultHidden: true } : {}),
    });
  }
  return { meshes, missing, tris: lod.indices.length / 3, verts: lod.pos.length / 3 };
}

/** Archive entry → export of the package the entry belongs to. */
export async function exportOf3(main: VFile): Promise<{ pkg: UPackage3; exp: Export3 }> {
  const { ue3PackageOf } = await import('./ue3archive');
  const pkg = ue3PackageOf(main.archive);
  if (!pkg) throw new Error('Объект Unreal Engine 3 открывается из пакета (.upk): откройте пакет или «Папку игры»');
  const { exp } = JSON.parse(new TextDecoder().decode(new Uint8Array(await main.arrayBuffer()))) as { exp: number };
  const e = pkg.exports[exp];
  if (!e) throw new Error('Объект не найден в пакете');
  return { pkg, exp: e };
}

export async function loadStaticMesh3(main: VFile): Promise<Model> {
  const { pkg, exp } = await exportOf3(main);
  const sm = await staticMeshParts3(pkg, exp);
  if (!sm.meshes.length) throw new Error(`${exp.name}: в StaticMesh нет треугольников`);
  const info = [`Unreal Engine 3 StaticMesh: ${pkg.objPath(pkg.exports.indexOf(exp) + 1)} (пакет v${pkg.ver})`, `Секций ${sm.meshes.length}, вершин ${sm.verts}, треугольников ${sm.tris}`];
  if (sm.missing.length) info.push(`Материалы без текстуры: ${[...new Set(sm.missing)].slice(0, 6).join('; ')}`);
  return { meshes: sm.meshes, skeleton: null, motions: [], bounds: boundsOf(sm.meshes), flipZ: false, defaultZUp: true, cameraYaw: 0, info };
}
