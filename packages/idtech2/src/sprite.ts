// Quake sprites (.spr, "IDSP" v1): frames of 8-bit pixels in the Quake palette (index 255 transparent), single frames
// or groups (an animated frame); Quake II sprites (.sp2, "IDS2" v2): frames are .pcx pictures by path.
// Shown as 2D content: all frames side by side on the XY plane, one pixel = one unit, and one animation that plays
// them in place (10 frames per second, or the group intervals of a Quake sprite).
import type { LoadContext } from '@gmvjs/core/plugin';
import type { DecodedImage, Mesh, Model, VertexMotion } from '@gmvjs/core/types';

export interface SpriteFrame { image?: DecodedImage; texture?: string; width: number; height: number; originX: number; originY: number; time: number }

const GAP = 4, FPS = 10;

export function readQuakeSprite(u8: Uint8Array, palette: Uint8Array | null): { type: number; frames: SpriteFrame[] } {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), I = (o: number) => dv.getInt32(o, true);
  if (u8.length < 36 || String.fromCharCode(u8[0]!, u8[1]!, u8[2]!, u8[3]!) !== 'IDSP' || I(4) !== 1) throw new Error('Не спрайт Quake (IDSP v1)');
  const type = I(8), n = I(24), frames: SpriteFrame[] = [];
  let p = 36;
  const single = (time: number) => {
    const ox = I(p), oy = I(p + 4), w = I(p + 8), h = I(p + 12);
    p += 16;
    if (w <= 0 || h <= 0 || w > 4096 || h > 4096 || p + w * h > u8.length) throw new Error('Спрайт: битый кадр');
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const c = u8[p + i]!;
      if (palette) { rgba[i * 4] = palette[c * 3]!; rgba[i * 4 + 1] = palette[c * 3 + 1]!; rgba[i * 4 + 2] = palette[c * 3 + 2]!; }
      else rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = c;
      rgba[i * 4 + 3] = c === 255 ? 0 : 255;
    }
    p += w * h;
    frames.push({ image: { width: w, height: h, rgba }, width: w, height: h, originX: ox, originY: oy, time });
  };
  for (let f = 0; f < n && p + 4 <= u8.length; f++) {
    const group = I(p);
    p += 4;
    if (group === 0) { single(1 / FPS); continue; }
    const k = I(p), times: number[] = [];
    p += 4;
    for (let i = 0; i < k; i++) times.push(dv.getFloat32(p + i * 4, true));
    p += k * 4;
    // intervals are cumulative end times
    for (let i = 0; i < k; i++) single(Math.max(1e-3, times[i]! - (i ? times[i - 1]! : 0)));
  }
  if (!frames.length) throw new Error('В спрайте нет кадров');
  return { type, frames };
}

export function readQuake2Sprite(u8: Uint8Array): SpriteFrame[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 12 || String.fromCharCode(u8[0]!, u8[1]!, u8[2]!, u8[3]!) !== 'IDS2' || dv.getInt32(4, true) !== 2) throw new Error('Не спрайт Quake II (IDS2 v2)');
  const n = dv.getInt32(8, true), out: SpriteFrame[] = [];
  for (let f = 0, p = 12; f < n && p + 80 <= u8.length; f++, p += 80) {
    let name = '';
    for (let i = 0; i < 64 && u8[p + 16 + i]; i++) name += String.fromCharCode(u8[p + 16 + i]!);
    out.push({ texture: name.replace(/\\/g, '/'), width: dv.getInt32(p, true), height: dv.getInt32(p + 4, true), originX: dv.getInt32(p + 8, true), originY: dv.getInt32(p + 12, true), time: 1 / FPS });
  }
  if (!out.length) throw new Error('В спрайте нет кадров');
  return out;
}

/** Frames side by side, aligned on their origins' baseline; the animation shows one frame at a time in place. */
export function spriteModel(frames: SpriteFrame[], label: string, info: string[]): Model {
  const meshes: Mesh[] = [];
  let x = 0;
  for (const [i, f] of frames.entries()) {
    const left = x, top = f.originY, w = f.width, h = f.height;
    meshes.push({
      name: `${label} · ${i + 1}`, texture: f.texture ?? `2d:${label}:${i}`, ...(f.image ? { image: f.image } : {}),
      vertexCount: 4, pos: new Float32Array([left, top, 0, left + w, top, 0, left, top - h, 0, left + w, top - h, 0]),
      nor: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), uv: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      bone: new Float32Array(16), weight: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), indices: Uint16Array.from([0, 2, 1, 1, 2, 3]),
      skinned: false, alphaTest: true,
    });
    x += w + GAP;
  }
  const rest = meshes.map((m) => m.pos.slice());
  const total = frames.reduce((s, f) => s + f.time, 0);
  const motions: VertexMotion[] = frames.length > 1 ? [{ kind: 'vertex', name: label, start: 0, count: frames.length, fps: frames.length / total, duration: total, frames: frames.length }] : [];
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  for (const r of rest) for (let i = 0; i < 12; i += 3) { minX = Math.min(minX, r[i]!); maxX = Math.max(maxX, r[i]!); minY = Math.min(minY, r[i + 1]!); maxY = Math.max(maxY, r[i + 1]!); }
  return {
    meshes, skeleton: null, motions, view2d: true, defaultZUp: false, cameraYaw: 0, info,
    bounds: { min: [minX, minY, 0], max: [maxX, maxY, 0] },
    animate(motion, t, loop) {
      if (!motion) { meshes.forEach((m, i) => m.pos.set(rest[i]!)); return; }
      let tt = loop ? t % total : Math.min(t, total - 1e-6), k = 0;
      while (k < frames.length - 1 && tt >= frames[k]!.time) { tt -= frames[k]!.time; k++; }
      const x0 = rest[0]![0]!;
      meshes.forEach((m, i) => {
        if (i === k) { const r = rest[i]!, dx = x0 - r[0]!; for (let v = 0; v < 4; v++) { m.pos[v * 3] = r[v * 3]! + dx; m.pos[v * 3 + 1] = r[v * 3 + 1]!; m.pos[v * 3 + 2] = 0; } }
        else m.pos.fill(0);
      });
    },
  };
}

export async function loadSprite(main: { name: string; arrayBuffer(): Promise<ArrayBuffer> }, ctx: LoadContext): Promise<Model> {
  const u8 = new Uint8Array(await main.arrayBuffer()), label = main.name.replace(/\.[^.]+$/, '');
  if (u8[3] === 0x32) { // IDS2
    const frames = readQuake2Sprite(u8);
    return spriteModel(frames, label, [`Quake II sprite: кадров ${frames.length}`, `Кадры: ${[...new Set(frames.map((f) => f.texture))].slice(0, 4).join(', ')}${frames.length > 4 ? '…' : ''}`]);
  }
  const palette = await ctx.readPath('gfx/palette.lmp');
  const { type, frames } = readQuakeSprite(u8, palette);
  const kinds = ['к камере (вертикально)', 'к камере', 'по направлению', 'неподвижный', 'к камере с наклоном'];
  return spriteModel(frames, label, [`Quake sprite: кадров ${frames.length}, ориентация: ${kinds[type] ?? type}`, palette ? 'Палитра: gfx/palette.lmp' : 'Палитра Quake не найдена (откройте pak0.pak) — в градациях серого']);
}
