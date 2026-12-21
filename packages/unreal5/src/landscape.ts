// Landscape components of UE levels: a grid of (ComponentSizeQuads + 1)² vertices in component space (one unit per
// quad), heights from the heightmap texture (R high byte, G low byte; (h - 32768) / 128 units), split into
// NumSubsections² subsections of SubsectionSizeQuads + 1 texels each in the heightmap (edge vertices repeat there).
import type { DecodedImage, Mesh } from '@gmvjs/core/types';
import type { Props } from './props';

export interface LandscapeGrid {
  /** Quads per component side. */
  size: number;
  subsectionQuads: number;
  subsections: number;
  /** HeightmapScaleBias: z, w = texel offset (0..1) of this component in a shared heightmap. */
  bias: [number, number];
}

export function landscapeGrid(p: Props): LandscapeGrid {
  const sb = (p.HeightmapScaleBias as number[] | undefined) ?? [0, 0, 0, 0];
  const subsections = Number(p.NumSubsections ?? 1), subsectionQuads = Number(p.SubsectionSizeQuads ?? p.ComponentSizeQuads ?? 0);
  return { size: Number(p.ComponentSizeQuads ?? subsectionQuads * subsections), subsectionQuads, subsections, bias: [sb[2] ?? 0, sb[3] ?? 0] };
}

/** Height of a heightmap texel in component units. */
const heightAt = (img: DecodedImage, x: number, y: number): number => {
  const i = (Math.min(img.height - 1, y) * img.width + Math.min(img.width - 1, x)) * 4, rgba = img.rgba!;
  return ((rgba[i]! << 8) | rgba[i + 1]!) / 128 - 256;
};

/**
 * Mesh of one component: positions in component space, normals from the heights, uv = 0..1 over the component.
 * `step` > 1 keeps every step-th vertex (lower detail); `clip` = quads x0, y0, x1, y1 to keep (uv spans the clip).
 */
export function landscapeMesh(g: LandscapeGrid, heightmap: DecodedImage, step = 1, clip: readonly [number, number, number, number] = [0, 0, g.size, g.size]): { pos: Float32Array; nor: Float32Array; uv: Float32Array; indices: Uint32Array; vertexCount: number } {
  const n = g.size, sq = g.subsectionQuads, ox = Math.round(g.bias[0] * heightmap.width), oy = Math.round(g.bias[1] * heightmap.height);
  // texel of a component vertex: subsection index + position inside it (the shared edge belongs to the next one)
  const texel = (v: number, o: number) => { const s = Math.min(g.subsections - 1, Math.floor(v / sq)); return o + s * (sq + 1) + (v - s * sq); };
  const H = (x: number, y: number) => heightAt(heightmap, texel(Math.min(n, Math.max(0, x)), ox), texel(Math.min(n, Math.max(0, y)), oy));
  const axis = (a: number, b: number) => { const v: number[] = []; for (let x = a; x < b; x += step) v.push(x); v.push(b); return v; };
  const xs = axis(clip[0], clip[2]), ys = axis(clip[1], clip[3]);
  const m = xs.length, mj = ys.length, count = m * mj;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  for (let j = 0; j < mj; j++) for (let i = 0; i < m; i++) {
    const x = xs[i]!, y = ys[j]!, k = j * m + i;
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = H(x, y);
    const dx = (H(x + 1, y) - H(x - 1, y)) / 2, dy = (H(x, y + 1) - H(x, y - 1)) / 2, l = Math.hypot(dx, dy, 1);
    nor[k * 3] = -dx / l; nor[k * 3 + 1] = -dy / l; nor[k * 3 + 2] = 1 / l;
    uv[k * 2] = (x - clip[0]) / (clip[2] - clip[0]); uv[k * 2 + 1] = (y - clip[1]) / (clip[3] - clip[1]);
  }
  const indices = new Uint32Array((m - 1) * (mj - 1) * 6);
  let q = 0;
  for (let j = 0; j < mj - 1; j++) for (let i = 0; i < m - 1; i++) {
    const a = j * m + i, b = a + 1, c = a + m, d = c + 1;
    indices.set([a, c, b, b, c, d], q); q += 6;
  }
  return { pos, nor, uv, indices, vertexCount: count };
}

/** A landscape part as a viewer mesh (no texture: a flat soil colour unless the caller sets an image). */
export function landscapePart(name: string, geo: ReturnType<typeof landscapeMesh>): Mesh {
  return {
    name, texture: '', vertexCount: geo.vertexCount, pos: geo.pos, nor: geo.nor, uv: geo.uv,
    bone: new Float32Array(geo.vertexCount * 4), weight: new Float32Array(geo.vertexCount * 4), indices: geo.indices, skinned: false, color: [0.36, 0.33, 0.26],
  };
}
