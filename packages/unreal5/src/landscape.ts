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

/** Sample positions along a component side: every `step` quads, the last edge always included. */
export function landscapeAxis(size: number, step: number): number[] {
  const v: number[] = [];
  for (let x = 0; x < size; x += step) v.push(x);
  v.push(size);
  return v;
}

/** Full-resolution heights of a component: (size + 1)² values in component units. */
export function landscapeHeights(g: LandscapeGrid, heightmap: DecodedImage): Float32Array {
  const n = g.size + 1, sq = g.subsectionQuads, ox = Math.round(g.bias[0] * heightmap.width), oy = Math.round(g.bias[1] * heightmap.height);
  const texel = (v: number, o: number) => { const s = Math.min(g.subsections - 1, Math.floor(v / sq)); return o + s * (sq + 1) + (v - s * sq); };
  const tx = Array.from({ length: n }, (_, i) => Math.min(heightmap.width - 1, texel(i, ox))), h = new Float32Array(n * n), rgba = heightmap.rgba!;
  for (let j = 0; j < n; j++) {
    const row = Math.min(heightmap.height - 1, texel(j, oy)) * heightmap.width;
    for (let i = 0; i < n; i++) { const k = (row + tx[i]!) * 4; h[j * n + i] = ((rgba[k]! << 8) | rgba[k + 1]!) / 128 - 256; }
  }
  return h;
}

/** Heights at the positions `to` (a subset of `from`) of a square grid sampled at `from`. */
export function resampleHeights(h: Float32Array, from: readonly number[], to: readonly number[]): Float32Array {
  const at = new Map(from.map((x, i) => [x, i])), idx = to.map((x) => at.get(x) ?? from.length - 1), n = from.length, m = to.length, out = new Float32Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) out[j * m + i] = h[idx[j]! * n + idx[i]!]!;
  return out;
}

/**
 * Terrain chunk from heights sampled at xs × xs (component units, xs from landscapeAxis), placed by M (row vectors,
 * component → model space), with a skirt hanging `skirt` model units down along its border (hides cracks between
 * neighbours at other levels of detail). `uv(x, y)` maps component coordinates to texture coordinates.
 */
export function terrainChunk(name: string, h: Float32Array, xs: readonly number[], M: ArrayLike<number>, skirt: number, uv: (x: number, y: number) => [number, number]): Mesh {
  const n = xs.length, border = 4 * (n - 1), count = n * n + border;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), tex = new Float32Array(count * 2);
  const put = (k: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    for (let c = 0; c < 3; c++) pos[k * 3 + c] = x * M[c]! + y * M[4 + c]! + z * M[8 + c]! + M[12 + c]!;
    const a = nx * M[0]! + ny * M[4]! + nz * M[8]!, b = nx * M[1]! + ny * M[5]! + nz * M[9]!, d = nx * M[2]! + ny * M[6]! + nz * M[10]!, l = Math.hypot(a, b, d) || 1;
    nor[k * 3] = a / l; nor[k * 3 + 1] = b / l; nor[k * 3 + 2] = d / l;
    const [u, v] = uv(x, y); tex[k * 2] = u; tex[k * 2 + 1] = v;
  };
  const c = (i: number) => Math.min(n - 1, Math.max(0, i)), H = (i: number, j: number) => h[c(j) * n + c(i)]!;
  // normal in component space (grid in quads, heights in the same units)
  const N = (i: number, j: number): [number, number, number] => {
    const dx = (H(i + 1, j) - H(i - 1, j)) / (xs[c(i + 1)]! - xs[c(i - 1)]! || 1), dy = (H(i, j + 1) - H(i, j - 1)) / (xs[c(j + 1)]! - xs[c(j - 1)]! || 1);
    return [-dx, -dy, 1];
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(j * n + i, xs[i]!, xs[j]!, H(i, j), ...N(i, j));
  // skirt: the border ring again, lowered (model units through the scale of M's Z row)
  const ring: number[] = [];
  for (let i = 0; i < n - 1; i++) ring.push(i);
  for (let j = 0; j < n - 1; j++) ring.push(j * n + n - 1);
  for (let i = n - 1; i > 0; i--) ring.push((n - 1) * n + i);
  for (let j = n - 1; j > 0; j--) ring.push(j * n);
  const zs = Math.hypot(M[8]!, M[9]!, M[10]!) || 1;
  ring.forEach((v, r) => { const i = v % n, j = Math.floor(v / n); put(n * n + r, xs[i]!, xs[j]!, H(i, j) - skirt / zs, ...N(i, j)); });
  const flip = M[0]! * (M[5]! * M[10]! - M[6]! * M[9]!) - M[1]! * (M[4]! * M[10]! - M[6]! * M[8]!) + M[2]! * (M[4]! * M[9]! - M[5]! * M[8]!) < 0;
  const idx = new Uint32Array((n - 1) * (n - 1) * 6 + border * 6);
  let q = 0;
  const tri = (a: number, b: number, d: number) => { idx[q++] = a; if (flip) { idx[q++] = d; idx[q++] = b; } else { idx[q++] = b; idx[q++] = d; } };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, d = a + n, e = d + 1; tri(a, d, b); tri(b, d, e); }
  for (let r = 0; r < border; r++) { const a = ring[r]!, b = ring[(r + 1) % border]!, sa = n * n + r, sb = n * n + ((r + 1) % border); tri(a, b, sa); tri(b, sb, sa); }
  return {
    name, texture: '', vertexCount: count, pos, nor, uv: tex, bone: new Float32Array(0), weight: new Float32Array(0), indices: idx, skinned: false, color: [0.36, 0.33, 0.26],
  };
}
