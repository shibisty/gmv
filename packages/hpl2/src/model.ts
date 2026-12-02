// HPL2 .msh → meshes, skeleton and animations. Bones: local matrices from the file (row-major → column-major),
// bind = their product down the hierarchy, offset = inverse bind world (cBone::GetInvWorldTransform).
// An animation key is applied on top of the bind pose (cAnimationTrack::ApplyToNode + cNode3D::UpdateMatrix):
// rotation = bindRotation · q, translation = bindTranslation + t.
import { boundsOf, computeNormals, makeIndices, skinnedBounds } from '@gmvjs/core/geometry';
import { matToTRS, mulCol, transpose } from '@gmvjs/core/math';
import { NodeSkeleton, type SkeletonNode } from '@gmvjs/core/skeleton';
import type { Mesh, Model, NodeChannel, NodeMotion, VFile } from '@gmvjs/core/types';
import type { LoadContext } from '@gmvjs/core/plugin';
import { GameFiles, fileBase, normPath } from './files';
import { EL, readAnm, readMsh, type MshAnimation, type MshBone, type MshFile } from './msh';

/** General 4×4 inverse (column-major). */
export function invert(m: ArrayLike<number>): Float64Array {
  const a = Array.from(m), o = new Float64Array(16);
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a as number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) { o[0] = o[5] = o[10] = o[15] = 1; return o; }
  det = 1 / det;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return o;
}

/** HPL row-major matrix → column-major. */
export const colMajor = (m: ArrayLike<number>) => transpose(m);

export function skeletonOf(bones: MshBone[]): NodeSkeleton {
  const world: Float64Array[] = [];
  const nodes: SkeletonNode[] = bones.map((b, i) => {
    const local = colMajor(b.m);
    world[i] = b.parent >= 0 ? mulCol(world[b.parent]!, local) : local;
    return { name: b.name, parent: b.parent, local, offset: invert(world[i]!) };
  });
  return new NodeSkeleton(nodes);
}

const qmul = (a: number[], b: number[]) => [
  a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]! - a[3]! * b[3]!,
  a[0]! * b[1]! + a[1]! * b[0]! + a[2]! * b[3]! - a[3]! * b[2]!,
  a[0]! * b[2]! - a[1]! * b[3]! + a[2]! * b[0]! + a[3]! * b[1]!,
  a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]! + a[3]! * b[0]!,
];

export const TPS = 30;

export function animMotion(anim: MshAnimation, bones: MshBone[], name: string): NodeMotion {
  const byName = new Map(bones.map((b, i) => [b.name.toLowerCase(), i] as const));
  const chan = new Map<number, NodeChannel>();
  let end = anim.length;
  for (const tr of anim.tracks) {
    const bi = byName.get(tr.name.toLowerCase());
    if (bi === undefined || !tr.keys.length) continue;
    const bind = matToTRS(colMajor(bones[bi]!.m));
    const pos: Array<[number, number[]]> = [], rot: Array<[number, number[]]> = [];
    for (const k of tr.keys) {
      const f = k.time * TPS;
      end = Math.max(end, k.time);
      pos.push([f, [bind.t[0]! + k.t[0]!, bind.t[1]! + k.t[1]!, bind.t[2]! + k.t[2]!]]);
      rot.push([f, qmul(bind.q, [k.q[3]!, k.q[0]!, k.q[1]!, k.q[2]!])]);
    }
    chan.set(bi, { pos, rot, scl: null });
  }
  return { kind: 'node', name, tps: TPS, chan, duration: end, frames: Math.round(end * TPS) + 1 };
}

export interface BuildOpts { label?: string; files?: GameFiles; skin?: boolean; /** false: drop collision-only submeshes. */ colliders?: boolean }

/** Submeshes → Mesh (positions in mesh space; skinned ones carry up to 4 bones per vertex). */
export async function mshMeshes(file: MshFile, opts: BuildOpts = {}): Promise<Mesh[]> {
  const out: Mesh[] = [];
  const skin = opts.skin !== false && file.bones.length > 0;
  for (const s of file.submeshes) {
    const n = s.vertexCount;
    const arr = (t: number) => s.arrays.find((a) => a.type === t);
    const P = arr(EL.Position), N = arr(EL.Normal), T = arr(EL.Texture0);
    if (!P || !n || !s.indices.length || (s.collide && opts.colliders === false)) continue;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = Number(P.data[i * P.elements + c] ?? 0);
    if (T) for (let i = 0; i < n; i++) { uv[i * 2] = Number(T.data[i * T.elements]); uv[i * 2 + 1] = Number(T.data[i * T.elements + 1]); }
    const idx = Array.from(s.indices).filter((v) => v >= 0 && v < n);
    let nor: Float32Array;
    if (N && N.elements >= 3) { nor = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) nor[i * 3 + c] = Number(N.data[i * N.elements + c]); }
    else nor = computeNormals(pos, idx);
    const bone = new Float32Array(n * 4), weight = new Float32Array(n * 4);
    let skinned = false;
    if (skin && s.pairs.vtx.length) {
      const used = new Uint8Array(n);
      for (let k = 0; k < s.pairs.vtx.length; k++) {
        const v = s.pairs.vtx[k]!, b = s.pairs.bone[k]!, w = s.pairs.weight[k]!;
        if (v < 0 || v >= n || b < 0 || b >= file.bones.length || used[v]! >= 4) continue;
        bone[v * 4 + used[v]!] = b; weight[v * 4 + used[v]!] = w; used[v]!++;
      }
      for (let v = 0; v < n; v++) {
        const sum = weight[v * 4]! + weight[v * 4 + 1]! + weight[v * 4 + 2]! + weight[v * 4 + 3]!;
        if (sum > 0) for (let c = 0; c < 4; c++) weight[v * 4 + c]! /= sum;
        else weight[v * 4] = 1; // unweighted vertex: follows bone 0
      }
      skinned = true;
    } else for (let v = 0; v < n; v++) weight[v * 4] = 1;
    const mat = opts.files && s.material ? await opts.files.mat(s.material) : null;
    const m: Mesh = {
      name: opts.label ? `${opts.label} · ${s.name}` : s.name, texture: mat?.diffuse || s.material.replace(/\.mat$/i, ''), material: s.material,
      vertexCount: n, pos, nor, uv, bone, weight, indices: makeIndices(n, idx), skinned,
    };
    if (mat?.normal) m.normalMap = mat.normal;
    if (mat?.alpha) m.alphaTest = true;
    if (s.collide || mat?.hide) m.defaultHidden = true;
    out.push(m);
  }
  return out;
}

/** .anm files for a model: its folder and subfolders (entities/enemy/x/animations/*.anm). */
function animationFiles(main: VFile, ctx: LoadContext): Array<{ label: string; read: () => Promise<Uint8Array> }> {
  const p = normPath(main.path ?? main.name), dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '';
  const out: Array<{ label: string; read: () => Promise<Uint8Array> }> = [];
  if (dir) for (const a of ctx.archives) {
    if (!a.lookup(p)) continue;
    for (const e of a.entries) if (e.path.startsWith(dir) && e.path.endsWith('.anm')) out.push({ label: e.path.slice(dir.length).replace(/\.anm$/, '').replace(/^animations\//, ''), read: () => a.read(e) });
    break;
  }
  for (const f of ctx.files) if (/\.anm$/i.test(f.name) && f !== main) out.push({ label: f.name.replace(/\.anm$/i, ''), read: async () => new Uint8Array(await f.arrayBuffer()) });
  return out.sort((x, y) => x.label.localeCompare(y.label));
}

export async function loadMsh(main: VFile, ctx: LoadContext): Promise<Model> {
  const file = readMsh(new Uint8Array(await main.arrayBuffer()));
  // AMFP ships empty .msh stubs (header, no submeshes) next to entities whose <Mesh Filename> points elsewhere:
  // show that entity's model instead
  if (!file.submeshes.length) {
    const me = normPath(main.path ?? main.name), ent = await new GameFiles(ctx).read(me.replace(/\.msh$/, '.ent'));
    if (ent && fileBase(ent.path) === fileBase(me).replace(/\.msh$/, '.ent')) {
      const name = fileBase(ent.path), u8 = ent.u8;
      const m = await (await import('./ent')).loadEnt({ name, path: ent.path, size: u8.length, arrayBuffer: async () => u8.slice().buffer } as unknown as VFile, ctx, me);
      return { ...m, info: [`${main.name}: пустая заглушка, показана модель сущности ${name}`, ...m.info] };
    }
    throw new Error(`${main.name}: пустая модель (заглушка без сеток)`);
  }
  const files = new GameFiles(ctx);
  const meshes = await mshMeshes(file, { files });
  if (!meshes.length) throw new Error(`${main.name}: в модели нет геометрии`);
  const info = [`HPL2 MSH · ${main.name}`, `сеток: ${meshes.length}, треугольников: ${meshes.reduce((s, m) => s + m.indices.length / 3, 0)}`];
  const vis = meshes.filter((m) => !m.defaultHidden);
  if (!file.bones.length) return { meshes, skeleton: null, motions: [], bounds: boundsOf(vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info };
  const skeleton = skeletonOf(file.bones);
  const motions: NodeMotion[] = file.animations.map((a, i) => animMotion(a, file.bones, a.name.split(/[\\/]/).pop()?.replace(/\.dae_anim$/i, '') || `anim${i}`));
  for (const f of animationFiles(main, ctx))
    motions.push({ kind: 'node', name: f.label, tps: TPS, chan: new Map(), duration: 0, source: 'model', load: async () => ({ ...animMotion(readAnm(await f.read()), file.bones, f.label), source: 'model' }) } as NodeMotion);
  info.push(`костей: ${file.bones.length}${motions.length ? `, анимаций: ${motions.length}` : ''}`);
  return {
    meshes, skeleton, motions, bounds: skinnedBounds(skeleton, vis.length ? vis : meshes), defaultZUp: false, cameraYaw: 0, info,
    loadMotions: async (f: VFile) => [animMotion(readAnm(new Uint8Array(await f.arrayBuffer())), file.bones, f.name.replace(/\.anm$/i, ''))],
  };
}
