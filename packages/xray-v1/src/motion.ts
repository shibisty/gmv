// X-Ray animations (OGF/OMF/SDK): quantized per-frame quaternions and positions, body parts (S_SMPARAMS).
import type { Motion, MotionBase } from '@gmvjs/core/types';

export interface XrayTrack {
  rot: Int16Array;
  trans: Float32Array;
  constT?: boolean;
}
export interface XrayMotion extends MotionBase {
  kind: 'xray';
  frames: number;
  /** Tracks by model bone number; a gap means the bone is not animated (it stays in the bind pose). */
  tracks: XrayTrack[];
  /** Body part (legs, torso, head) or "effect", if the animation does not drive the whole skeleton. */
  part?: string;
  /** Animations of other body parts playing at the same time (legs + torso): bones without their own track take it from them. */
  layers?: XrayMotion[];
}

declare module '@gmvjs/core/types' {
  interface MotionKinds { xray: XrayMotion }
}

/** The "effect" part: an animation of one bone on top of the rest (esmFX). */
export const XRAY_FX_PART = 'эффект';

/**
 * Layers for an animation of one body part (as in the game, legs and torso play different animations): for every other part,
 * its animation sharing the most words in the name ("norm_torso_2_walk_0" → "norm_walk_fwd_0"), on a tie "idle"/"stand".
 */
export function autoLayers(main: XrayMotion, list: readonly Motion[]): XrayMotion[] {
  if (!main.part || main.part === XRAY_FX_PART) return [];
  const words = (n: string) => n.toLowerCase().split(/[_\s]+/).filter((w) => w && !/^\d+$/.test(w) && !['norm', 'torso', 'legs', 'head'].includes(w));
  const mw = new Set(words(main.name));
  const best = new Map<string, [XrayMotion, number]>();
  for (const x of list) {
    if (x.kind !== 'xray' || !x.part || x.part === main.part || x.part === XRAY_FX_PART || x.load) continue;
    const w = words(x.name);
    const score = w.filter((k) => mw.has(k)).length * 10 + (w.some((k) => k === 'idle' || k === 'stand') ? 2 : 0) - w.length * 0.1 - (x.name.endsWith('_') ? 1 : 0);
    const cur = best.get(x.part);
    if (!cur || score > cur[1]) best.set(x.part, [x, score]);
  }
  return [...best.values()].map(([x]) => x);
}
