// S.T.A.L.K.E.R. 2 baked foliage (BakedFoliageActor): trees, bushes and grass of a landscape component, split into a
// grid of subcomponents per mesh. Each subcomponent holds quantized transforms in one bulk data entry: per instance
// yaw, pitch, roll (u8 each, between MinRotation and MaxRotation), scale (u8: one value, or XY + Z, or X + Y + Z by
// ScaleMode), position X, Y (u16) and Z (u16, or u8 when bIsHeight8Bit), between MinPosition and MaxPosition; the
// position is relative to the subcomponent's cell of the actor. Layout taken from the game's own decoder.
import type { Props } from './props';
import type { BulkEntry } from './zen';
import { transform, type Mat } from './map';

export const FOLIAGE_TYPES = ['TreeBakedFoliage', 'BushBakedFoliage', 'GrassBakedFoliage'] as const;
export type FoliageType = (typeof FOLIAGE_TYPES)[number];

export interface FoliageSub {
  /** Index of the subcomponent cell in the actor (x fastest). */
  cell: number;
  cells: number;
  num: number;
  scaleMode: number;
  height8: boolean;
  min: number[][];
  max: number[][];
  /** Bulk data entry index. */
  bulk: number;
}

export interface FoliageMesh { type: FoliageType; mesh: string; subs: FoliageSub[] }

const SCALE_MODES = ['Uniform', 'HorizontalUniform', 'NonUniform'];
const scaleModeOf = (v: unknown): number => (typeof v === 'number' ? v : Math.max(0, SCALE_MODES.indexOf(String(v ?? '').split('::').pop()!)));

/** Bytes per instance record. */
export const foliageRecordSize = (s: Pick<FoliageSub, 'scaleMode' | 'height8'>): number => 3 + (s.scaleMode + 1) + 4 + (s.height8 ? 1 : 2);

/** Meshes and subcomponents of the actor's BakedFoliage property, bulk entries numbered in serialization order. */
export function foliageMeshes(actor: Props): FoliageMesh[] {
  const baked = (actor.BakedFoliage ?? {}) as Props;
  const out: FoliageMesh[] = [];
  let bulk = 0;
  for (const type of FOLIAGE_TYPES) {
    for (const h of (((baked[type] ?? {}) as Props).HISMsOrISMs as Props[] | undefined) ?? []) {
      const slots = (h.Subcomponents as Props[][] | undefined) ?? [];
      const subs: FoliageSub[] = [];
      slots.forEach((list, cell) => {
        for (const s of list) {
          const r = (s.Ranges ?? {}) as Props;
          const v = (k: string, d: number[]) => ((r[k] as number[] | undefined) ?? d);
          subs.push({
            cell, cells: slots.length, num: Number(s.NumTransforms ?? 0), scaleMode: scaleModeOf(r.ScaleMode), height8: r.bIsHeight8Bit === true,
            min: [v('MinRotation', [0, 0, 0]), v('MinScale', [1, 1, 1]), v('MinPosition', [0, 0, 0])],
            max: [v('MaxRotation', [0, 0, 0]), v('MaxScale', [1, 1, 1]), v('MaxPosition', [0, 0, 0])],
            bulk: bulk++,
          });
        }
      });
      const mesh = (h.Mesh as { soft?: string } | undefined)?.soft?.split('.')[0];
      if (mesh) out.push({ type, mesh, subs });
    }
  }
  return out;
}

/** Bulk entry range covering a set of subcomponents (one read). */
export function foliageSpan(meshes: FoliageMesh[], bulk: readonly BulkEntry[]): { offset: number; size: number } | null {
  let lo = Infinity, hi = -Infinity;
  for (const m of meshes) for (const s of m.subs) {
    const e = bulk[s.bulk];
    if (!e || !s.num) continue;
    lo = Math.min(lo, e.offset); hi = Math.max(hi, e.offset + e.size);
  }
  return hi > lo ? { offset: lo, size: hi - lo } : null;
}

/**
 * Instance matrices (row vectors, UE axes, relative to the actor) of one subcomponent. `data` holds its records;
 * `cellSize` = actor extent / cells per side.
 */
export function foliageTransforms(s: FoliageSub, data: Uint8Array, cellSize: number): Mat[] {
  const rec = foliageRecordSize(s);
  if (data.length < rec * s.num) throw new Error(`листва: ${data.length} байт на ${s.num} экземпляров`);
  const side = Math.max(1, Math.round(Math.sqrt(s.cells)));
  const ox = (s.cell % side) * cellSize, oy = Math.floor(s.cell / side) * cellSize;
  const [rMin, sMin, pMin] = s.min as [number[], number[], number[]], [rMax, sMax, pMax] = s.max as [number[], number[], number[]];
  const lerp = (a: number, b: number, q: number, full: number) => a + (b - a) * (q / full);
  const out: Mat[] = [];
  for (let i = 0; i < s.num; i++) {
    const q = i * rec, b = (k: number) => data[q + k]!, w = (k: number) => data[q + k]! | (data[q + k + 1]! << 8);
    // FRotator3f: pitch, yaw, roll; bytes are yaw, pitch, roll
    const rot = [lerp(rMin[0]!, rMax[0]!, b(1), 255), lerp(rMin[1]!, rMax[1]!, b(0), 255), lerp(rMin[2]!, rMax[2]!, b(2), 255)];
    const sx = lerp(sMin[0]!, sMax[0]!, b(3), 255);
    let sy = sx, sz = sx, k = 4;
    if (s.scaleMode === 1) { sz = lerp(sMin[2]!, sMax[2]!, b(4), 255); k = 5; }
    else if (s.scaleMode === 2) { sy = lerp(sMin[1]!, sMax[1]!, b(4), 255); sz = lerp(sMin[2]!, sMax[2]!, b(5), 255); k = 6; }
    const x = lerp(pMin[0]!, pMax[0]!, w(k), 65535), y = lerp(pMin[1]!, pMax[1]!, w(k + 2), 65535);
    const z = s.height8 ? lerp(pMin[2]!, pMax[2]!, b(k + 4), 255) : lerp(pMin[2]!, pMax[2]!, w(k + 4), 65535);
    out.push(transform([x + ox, y + oy, z], rot, [sx, sy, sz]));
  }
  return out;
}
