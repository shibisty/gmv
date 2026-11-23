// GoldSrc sprites (.spr, "IDSP" v2): the first frame as an RGBA image. In maps they are grass, flames and glows
// (env_sprite, cycler_sprite); the viewer shows them as two crossed quads (a static stand-in for a camera-facing sprite).
import type { DecodedImage } from '@gmvjs/core/types';

/** texFormat: 0 normal, 1 additive, 2 index alpha (the index is the opacity), 3 alpha test (the last palette color is transparent). */
export interface Sprite { type: number; texFormat: number; width: number; height: number; image: DecodedImage; originX: number; originY: number; frames: number }

export function readSprite(buf: ArrayBuffer | Uint8Array): Sprite | null {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 44 || String.fromCharCode(u8[0]!, u8[1]!, u8[2]!, u8[3]!) !== 'IDSP' || dv.getInt32(4, true) !== 2) return null;
  const type = dv.getInt32(8, true), texFormat = dv.getInt32(12, true), frames = dv.getInt32(28, true);
  const nPal = dv.getUint16(40, true), pal = 42;
  let p = pal + nPal * 3;
  if (frames < 1 || p + 20 > u8.length) return null;
  // group frames (frametype 1): skip to the first single frame of the group
  let frameType = dv.getInt32(p, true);
  p += 4;
  if (frameType !== 0) { const n = dv.getInt32(p, true); p += 4 + n * 4; frameType = 0; }
  const ox = dv.getInt32(p, true), oy = dv.getInt32(p + 4, true), w = dv.getInt32(p + 8, true), h = dv.getInt32(p + 12, true);
  p += 16;
  if (w <= 0 || h <= 0 || w > 2048 || h > 2048 || p + w * h > u8.length) return null;
  const rgba = new Uint8Array(w * h * 4), last = nPal - 1;
  for (let i = 0; i < w * h; i++) {
    const c = u8[p + i]!, q = pal + Math.min(c, last) * 3;
    if (texFormat === 2) {
      // index alpha: the color is the last palette entry, the index is the opacity
      const L = pal + last * 3;
      rgba[i * 4] = u8[L]!; rgba[i * 4 + 1] = u8[L + 1]!; rgba[i * 4 + 2] = u8[L + 2]!; rgba[i * 4 + 3] = c;
      continue;
    }
    rgba[i * 4] = u8[q]!; rgba[i * 4 + 1] = u8[q + 1]!; rgba[i * 4 + 2] = u8[q + 2]!;
    rgba[i * 4 + 3] = texFormat === 3 && c === last ? 0 : texFormat === 1 ? Math.max(u8[q]!, u8[q + 1]!, u8[q + 2]!) : 255;
  }
  return { type, texFormat, width: w, height: h, image: { width: w, height: h, rgba }, originX: ox, originY: oy, frames };
}
