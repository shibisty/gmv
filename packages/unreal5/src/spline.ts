// SplineMeshComponent: a static mesh bent along one Hermite segment (UE's USplineMeshComponent::CalcSliceTransform).
// Positions along the forward axis map to 0..1 of the segment; the cross-section is placed in the frame built from
// the spline direction and the up vector, with roll, scale and offset interpolated between the ends.
import type { Mesh } from '@gmvjs/core/types';
import type { Props } from './props';

type V3 = [number, number, number];

export interface SplineParams {
  startPos: V3; startTangent: V3; endPos: V3; endTangent: V3;
  startScale: [number, number]; endScale: [number, number];
  startRoll: number; endRoll: number;
  startOffset: [number, number]; endOffset: [number, number];
  /** 0 = X, 1 = Y, 2 = Z. */
  forward: number;
  up: V3;
  /** Mesh extent along the forward axis mapped to the segment (null: the mesh bounds). */
  boundary: [number, number] | null;
  smooth: boolean;
}

const v3 = (v: unknown, d: V3): V3 => (Array.isArray(v) && v.length >= 3 ? [Number(v[0]), Number(v[1]), Number(v[2])] : d);
const v2 = (v: unknown, d: [number, number]): [number, number] => (Array.isArray(v) && v.length >= 2 ? [Number(v[0]), Number(v[1])] : d);

/** Spline parameters of a component; missing values are the component defaults (segment of 100 units along X). */
export function splineParams(p: Props): SplineParams {
  const s = (p.SplineParams ?? {}) as Props;
  const axis = String(p.ForwardAxis ?? 'X');
  const bmin = Number(p.SplineBoundaryMin ?? 0), bmax = Number(p.SplineBoundaryMax ?? 0);
  return {
    startPos: v3(s.StartPos, [0, 0, 0]), startTangent: v3(s.StartTangent, [100, 0, 0]),
    endPos: v3(s.EndPos, [100, 0, 0]), endTangent: v3(s.EndTangent, [100, 0, 0]),
    startScale: v2(s.StartScale, [1, 1]), endScale: v2(s.EndScale, [1, 1]),
    startRoll: Number(s.StartRoll ?? 0), endRoll: Number(s.EndRoll ?? 0),
    startOffset: v2(s.StartOffset, [0, 0]), endOffset: v2(s.EndOffset, [0, 0]),
    forward: axis.endsWith('Y') ? 1 : axis.endsWith('Z') ? 2 : 0,
    up: v3(p.SplineUpDir, [0, 0, 1]),
    boundary: bmin !== bmax ? [bmin, bmax] : null,
    smooth: p.bSmoothInterpRollScale === true,
  };
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Frame of the slice at alpha: origin, spline direction, cross-section axes (scaled). */
export function sliceFrame(s: SplineParams, alpha: number): { pos: V3; dir: V3; x: V3; y: V3 } {
  const t = alpha, t2 = t * t, t3 = t2 * t;
  const h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];
  const d = [6 * t2 - 6 * t, 3 * t2 - 4 * t + 1, -6 * t2 + 6 * t, 3 * t2 - 2 * t];
  const at = (w: number[], k: number) => w[0]! * s.startPos[k]! + w[1]! * s.startTangent[k]! + w[2]! * s.endPos[k]! + w[3]! * s.endTangent[k]!;
  const pos: V3 = [at(h, 0), at(h, 1), at(h, 2)];
  let dir = norm([at(d, 0), at(d, 1), at(d, 2)]);
  if (!Number.isFinite(dir[0])) dir = [1, 0, 0];
  const bx = norm(cross(s.up, dir)), by = norm(cross(dir, bx));
  const k = s.smooth ? alpha * alpha * (3 - 2 * alpha) : alpha;
  const lerp = (a: number, b: number) => a + (b - a) * k;
  const roll = lerp(s.startRoll, s.endRoll), c = Math.cos(roll), sn = Math.sin(roll);
  const ox = lerp(s.startOffset[0], s.endOffset[0]), oy = lerp(s.startOffset[1], s.endOffset[1]);
  const sx = lerp(s.startScale[0], s.endScale[0]), sy = lerp(s.startScale[1], s.endScale[1]);
  const X: V3 = [c * bx[0] - sn * by[0], c * bx[1] - sn * by[1], c * bx[2] - sn * by[2]];
  const Y: V3 = [c * by[0] + sn * bx[0], c * by[1] + sn * bx[1], c * by[2] + sn * bx[2]];
  return {
    pos: [pos[0] + ox * bx[0] + oy * by[0], pos[1] + ox * bx[1] + oy * by[1], pos[2] + ox * bx[2] + oy * by[2]],
    dir, x: [X[0] * sx, X[1] * sx, X[2] * sx], y: [Y[0] * sy, Y[1] * sy, Y[2] * sy],
  };
}

/** Copies of mesh parts (UE axes, component space) bent along the spline. */
export function bendParts(parts: Mesh[], s: SplineParams): Mesh[] {
  const f = s.forward, a = (f + 1) % 3, b = (f + 2) % 3;
  let lo = Infinity, hi = -Infinity;
  if (s.boundary) [lo, hi] = s.boundary;
  else for (const p of parts) for (let i = f; i < p.pos.length; i += 3) { lo = Math.min(lo, p.pos[i]!); hi = Math.max(hi, p.pos[i]!); }
  const span = hi - lo || 1;
  return parts.map((p) => {
    const pos = new Float32Array(p.pos.length), nor = new Float32Array(p.nor.length);
    for (let i = 0; i < p.vertexCount; i++) {
      const q = i * 3, fr = sliceFrame(s, (p.pos[q + f]! - lo) / span);
      const u = p.pos[q + a]!, v = p.pos[q + b]!;
      for (let k = 0; k < 3; k++) pos[q + k] = fr.pos[k]! + u * fr.x[k]! + v * fr.y[k]!;
      const nf = p.nor[q + f] ?? 0, na = p.nor[q + a] ?? 0, nb = p.nor[q + b] ?? 0;
      const n: V3 = [nf * fr.dir[0] + na * fr.x[0] + nb * fr.y[0], nf * fr.dir[1] + na * fr.x[1] + nb * fr.y[1], nf * fr.dir[2] + na * fr.x[2] + nb * fr.y[2]];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      nor[q] = n[0] / l; nor[q + 1] = n[1] / l; nor[q + 2] = n[2] / l;
    }
    return { ...p, pos, nor };
  });
}
