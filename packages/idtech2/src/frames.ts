// Per-frame models (vertex animation): shared by Quake MDL, Quake II MD2 (@gmvjs/idtech2) and Quake III MD3 (@gmvjs/idtech3).
import { boundsOf, computeNormals, makeIndices } from '@gmvjs/core/geometry';
import type { Mesh, Model, Motion, VertexMotion } from '@gmvjs/core/types';

export type FrameMesh = Mesh & { frames: { pos: Float32Array[]; nor: Float32Array[] } };

/**
 * Group frames into animations by name without trailing digits (stand01, stand02 -> stand; prowl_1 -> prowl).
 * A name that comes back later in the list gets a number (attak, …, attak 2).
 */
export function groupMotions(names: string[], fps: number): VertexMotion[] {
  const out: VertexMotion[] = [], keyOf: string[] = [];
  names.forEach((n, i) => {
    const base = n.replace(/\d+$/, '').replace(/[_\- ]+$/, '') || n, last = out[out.length - 1];
    if (last && keyOf[keyOf.length - 1] === base) { last.count++; last.duration = last.count / fps; }
    else { out.push({ kind: 'vertex', name: base, start: i, count: 1, fps, duration: 1 / fps }); keyOf.push(base); }
  });
  const seen = new Map<string, number>();
  for (const m of out) { const k = (seen.get(m.name) ?? 0) + 1; seen.set(m.name, k); if (k > 1) m.name = `${m.name} ${k}`; }
  return out.filter((m) => m.count > 1).length ? out : [{ kind: 'vertex', name: 'все кадры', start: 0, count: names.length, fps, duration: names.length / fps }];
}

export function makeAnimate(meshes: FrameMesh[]): (motion: Motion | null, t: number, loop: boolean) => void {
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
        const A = src[f0]!, B = src[f1]!;
        for (let k = 0; k < dst.length; k++) dst[k] = A[k]! + (B[k]! - A[k]!) * a;
      }
  };
}
export function frameModel(meshes: FrameMesh[], names: string[], fps: number, info: string[]): Model {
  const motions = names.length > 1 ? groupMotions(names, fps) : [];
  return { meshes, skeleton: null, motions, bounds: boundsOf(meshes), flipZ: false, defaultZUp: true, cameraYaw: Math.PI / 2, info, animate: makeAnimate(meshes) };
}
export function frameMesh(name: string, texture: string, uv: Float32Array, indices: number[], framePos: Float32Array[]): FrameMesh {
  const nv = uv.length / 2, nors = framePos.map((p) => computeNormals(p, indices));
  return { name, texture, shader: '', vertexCount: nv, pos: Float32Array.from(framePos[0]!), nor: Float32Array.from(nors[0]!), uv,
    bone: new Float32Array(nv * 4), weight: new Float32Array(nv * 4), indices: makeIndices(nv, indices), skinned: false, dynamic: true, frames: { pos: framePos, nor: nors } };
}

