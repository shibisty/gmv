// UE5 assets → gmv models: a StaticMesh LOD as meshes per section (UE left-handed axes mirrored by Y, as for the other
// Unreal engines), and texture parameters of material instances.
import { boundsOf } from '@gmvjs/core/geometry';
import type { Mesh, Model } from '@gmvjs/core/types';
import type { Props, Value } from './props';
import type { MeshLod } from './staticmesh';

/** Material of a section: object path of the material (import or export) and its slot name. */
export interface SectionMaterial { path: string; slot: string }

/** Meshes per non-empty section of a LOD; `mirror` flips Y (UE is left-handed) for display, UE axes are kept otherwise. */
export function lodMeshes(lod: MeshLod, materials: readonly SectionMaterial[], mirror: boolean): Mesh[] {
  const n = lod.vertexCount;
  const pos = lod.pos.slice(), nor = lod.nor.slice();
  if (mirror) for (let i = 1; i < pos.length; i += 3) { pos[i] = -pos[i]!; nor[i] = -nor[i]!; }
  const uv = lod.uvs[0] ?? new Float32Array(n * 2);
  const bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
  return lod.sections.filter((s) => s.triangles > 0).map((s, k) => {
    const m = materials[s.material];
    const idx = lod.indices.slice(s.firstIndex, s.firstIndex + s.triangles * 3);
    return { name: m?.slot || `section ${k}`, texture: m?.path ?? '', material: m?.path, vertexCount: n, pos, nor, uv, bone, weight, indices: idx, skinned: false };
  });
}

export function staticMeshModel(lod: MeshLod, materials: readonly SectionMaterial[], info: string[] = []): Model {
  const n = lod.vertexCount;
  const meshes = lodMeshes(lod, materials, true);
  const tris = lod.sections.reduce((a, s) => a + s.triangles, 0);
  return {
    meshes, skeleton: null, motions: [], bounds: boundsOf(meshes), flipZ: false, defaultZUp: true, cameraYaw: Math.PI / 2,
    info: [`StaticMesh: вершин ${n}, треугольников ${tris}, секций ${lod.sections.length}, UV-каналов ${lod.uvs.length}`, ...info],
  };
}

export interface TextureParam { name: string; texture: Value }

/** TextureParameterValues of a material instance. */
export const textureParams = (p: Props): TextureParam[] =>
  ((p.TextureParameterValues as Props[] | undefined) ?? []).map((t) => ({ name: String(((t.ParameterInfo as Props | undefined)?.Name) ?? ''), texture: t.ParameterValue ?? null }));

/** The parameter most likely holding the base color: by parameter name, then by the texture path suffix (_D, _BC…). */
export function pickBaseColor<T extends { name: string; path: string }>(params: readonly T[]): T | null {
  const byName = /^(d|diff(use)?|base ?colou?r|albedo|colou?r|tex(ture)?)\b/i, byPath = /_(d|bc|diff|diffuse|albedo|basecolor|c)$/i;
  return params.find((p) => byName.test(p.name.trim())) ?? params.find((p) => byPath.test(p.path)) ?? null;
}

export function pickNormal<T extends { name: string; path: string }>(params: readonly T[]): T | null {
  return params.find((p) => /^(n|normal|nrm)\b/i.test(p.name.trim())) ?? params.find((p) => /_(n|nm|nrm|normal)$/i.test(p.path)) ?? null;
}
