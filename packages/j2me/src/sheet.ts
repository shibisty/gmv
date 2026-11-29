// 2D content of a game as a sheet: images and sprite animations laid out as flat quads on the XY plane, one pixel
// = one unit, shown face-on without lighting (Model.view2d). An animation is a tile whose frames are quads at the
// same place; the selected animation shows the frame for the time, every other tile its first frame.
import type { DecodedImage, Mesh, Model, VertexMotion } from '@gmvjs/core/types';

export interface SheetFrame {
  image: DecodedImage;
  /** Top-left corner relative to the tile origin, pixels, y down. */
  x: number; y: number;
  /** Seconds this frame is shown. */
  time: number;
}

export interface SheetItem {
  label: string;
  /** One frame: a still image; several: an animation. */
  frames: SheetFrame[];
  /** Name of the animation in the list (animations only). */
  motion?: string;
}

const GAP = 8;

/** Layout on shelves about √(total area) wide, sorted by height so rows stay tight. */
export function sheetModel(items: readonly SheetItem[], info: string[] = []): Model {
  const boxes = items.map((it) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of it.frames) { x0 = Math.min(x0, f.x); y0 = Math.min(y0, f.y); x1 = Math.max(x1, f.x + f.image.width); y1 = Math.max(y1, f.y + f.image.height); }
    return { it, x0, y0, w: x1 - x0, h: y1 - y0 };
  }).filter((b) => b.w > 0 && b.h > 0);
  const area = boxes.reduce((s, b) => s + (b.w + GAP) * (b.h + GAP), 0);
  const rowWidth = Math.max(Math.sqrt(area) * 1.4, ...boxes.map((b) => b.w));
  const order = [...boxes].sort((a, b) => b.h - a.h);
  const meshes: Mesh[] = [];
  const tiles: Array<{ meshes: number[]; times: number[]; total: number; motion: number; x: number; y: number; w: number; h: number }> = [];
  const motions: VertexMotion[] = [];
  let x = 0, y = 0, rowH = 0;
  for (const b of order) {
    if (x > 0 && x + b.w > rowWidth) { x = 0; y += rowH + GAP; rowH = 0; }
    const tile = { meshes: [] as number[], times: [] as number[], total: 0, motion: -1, x, y: -y, w: b.w, h: b.h };
    for (const f of b.it.frames) {
      // sheet coordinates: x right, y down → model: X right, Y up
      const left = x + f.x - b.x0, top = -(y + f.y - b.y0), w = f.image.width, h = f.image.height;
      const pos = new Float32Array([left, top, 0, left + w, top, 0, left, top - h, 0, left + w, top - h, 0]);
      tile.meshes.push(meshes.length);
      tile.times.push(f.time);
      tile.total += f.time;
      meshes.push({
        name: b.it.frames.length > 1 ? `${b.it.label} · ${tile.meshes.length}` : b.it.label, texture: `2d:${b.it.label}:${tile.meshes.length}`, image: f.image,
        vertexCount: 4, pos, nor: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), uv: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
        bone: new Float32Array(16), weight: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), indices: Uint16Array.from([0, 2, 1, 1, 2, 3]),
        skinned: false, alphaTest: true,
      });
    }
    if (b.it.frames.length > 1) {
      tile.motion = motions.length;
      motions.push({ kind: 'vertex', name: b.it.motion ?? b.it.label, duration: Math.max(tile.total, 1e-3), start: 0, count: b.it.frames.length, fps: b.it.frames.length / Math.max(tile.total, 1e-3), frames: b.it.frames.length });
      tiles.push(tile);
    }
    x += b.w + GAP; rowH = Math.max(rowH, b.h);
  }
  // an animation is shown alone, so every quad moves
  if (motions.length) for (const m of meshes) m.dynamic = true;
  const rest = meshes.map((m) => m.pos.slice());
  const collapse = (tile: (typeof tiles)[number], k: number) => {
    tile.meshes.forEach((mi, i) => {
      const m = meshes[mi]!, r = rest[mi]!;
      if (i === k) { m.pos.set(r); return; }
      for (let v = 0; v < 4; v++) { m.pos[v * 3] = r[0]!; m.pos[v * 3 + 1] = r[1]!; m.pos[v * 3 + 2] = 0; }
    });
  };
  for (const t of tiles) collapse(t, 0);
  let maxX = 0, minY = 0;
  for (const m of meshes) for (let i = 0; i < m.pos.length; i += 3) { maxX = Math.max(maxX, m.pos[i]!); minY = Math.min(minY, m.pos[i + 1]!); }
  const hideAll = () => { for (const m of meshes) { const x0 = m.pos[0]!, y0 = m.pos[1]!; for (let v = 0; v < 4; v++) { m.pos[v * 3] = x0; m.pos[v * 3 + 1] = y0; } } };
  const restoreAll = () => { meshes.forEach((m, i) => m.pos.set(rest[i]!)); for (const t of tiles) collapse(t, 0); };
  /** The playing animation is drawn alone, enlarged to the sheet (pixels stay sharp), so it is seen without zooming. */
  const enlarge = (tile: (typeof tiles)[number], k: number) => {
    const sc = Math.min(maxX / tile.w, -minY / tile.h) * 0.9, ox = (maxX - tile.w * sc) / 2, oy = minY / 2 + (tile.h * sc) / 2;
    const mi = tile.meshes[k]!, m = meshes[mi]!, r = rest[mi]!;
    for (let v = 0; v < 4; v++) { m.pos[v * 3] = ox + (r[v * 3]! - tile.x) * sc; m.pos[v * 3 + 1] = oy + (r[v * 3 + 1]! - tile.y) * sc; m.pos[v * 3 + 2] = 0; }
  };
  let solo = false;
  const model: Model = {
    meshes, skeleton: null, motions, bounds: { min: [0, minY, -1], max: [maxX, 0, 1] }, view2d: true, cameraYaw: 0, defaultZUp: false, info,
    animate(motion, t, loop) {
      const tile = motion ? tiles.find((x) => motions[x.motion] === motion) : undefined;
      if (!tile) { if (solo) { restoreAll(); solo = false; } return; }
      let time = loop ? t % tile.total : Math.min(t, tile.total - 1e-6), k = 0;
      while (k < tile.times.length - 1 && time >= tile.times[k]!) { time -= tile.times[k]!; k++; }
      hideAll();
      enlarge(tile, k);
      solo = true;
    },
  };
  return model;
}
