// GoldSrc textures: miptex (8-bit with its own 256-color palette) inside BSP v30 and in WAD3 texture libraries.
import type { DecodedImage } from '@gmvjs/core/types';

/** WAD3 lump type of a miptex texture. */
const TYP_MIPTEX = 0x43;

const name16 = (u8: Uint8Array, o: number): string => {
  let s = '';
  for (let i = 0; i < 16 && u8[o + i]; i++) s += String.fromCharCode(u8[o + i]!);
  return s;
};

/** Texture name for lookup: lower case, without the animation/tiling frame prefix it shares with its frames. */
export const texKey = (name: string): string => name.toLowerCase();

/**
 * Decode a miptex at offset `o` (name[16], width, height, offsets[4], pixels of 4 mip levels, u16 count, palette RGB×256).
 * Returns null when the pixels are not stored here (a BSP texture that lives in a WAD).
 * Textures with "{" in front are alpha-tested: palette index 255 is transparent.
 */
export function decodeMiptex(u8: Uint8Array, o: number, end = u8.length): { name: string; width: number; height: number; image: DecodedImage | null } | null {
  if (o < 0 || o + 40 > end) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const name = name16(u8, o), w = dv.getUint32(o + 16, true), h = dv.getUint32(o + 20, true), p0 = dv.getUint32(o + 24, true);
  if (!w || !h || w > 4096 || h > 4096 || w * h > 4096 * 4096) return null;
  if (!p0) return { name, width: w, height: h, image: null };
  // palette after the 4 mip levels: (w*h)*(1 + 1/4 + 1/16 + 1/64), then a u16 count
  const pix = o + p0, mipBytes = w * h + (w >> 1) * (h >> 1) + (w >> 2) * (h >> 2) + (w >> 3) * (h >> 3);
  const pal = o + dv.getUint32(o + 36, true) + (w >> 3) * (h >> 3) + 2;
  const palOk = dv.getUint32(o + 36, true) && pal + 768 <= end ? pal : pix + mipBytes + 2;
  if (pix + w * h > end || palOk + 768 > end) return { name, width: w, height: h, image: null };
  const masked = name.startsWith('{'), rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = u8[pix + i]!, q = palOk + c * 3;
    if (masked && c === 255) { rgba[i * 4 + 3] = 0; continue; }
    rgba[i * 4] = u8[q]!; rgba[i * 4 + 1] = u8[q + 1]!; rgba[i * 4 + 2] = u8[q + 2]!; rgba[i * 4 + 3] = 255;
  }
  return { name, width: w, height: h, image: { width: w, height: h, rgba, name } };
}

/** WAD3: textures by name (lower case) -> offset of the miptex in the file; decoded on demand. */
export interface Wad {
  names: string[];
  get(name: string): DecodedImage | null;
}

export function readWad(buf: ArrayBuffer | Uint8Array): Wad | null {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 12 || String.fromCharCode(u8[0]!, u8[1]!, u8[2]!, u8[3]!) !== 'WAD3') return null;
  const n = dv.getInt32(4, true), dir = dv.getInt32(8, true);
  if (n < 0 || dir < 12 || dir + n * 32 > u8.length) return null;
  const at = new Map<string, [number, number]>();
  for (let i = 0; i < n; i++) {
    const o = dir + i * 32, pos = dv.getInt32(o, true), size = dv.getInt32(o + 4, true), type = u8[o + 12]!, comp = u8[o + 13]!;
    if (type !== TYP_MIPTEX || comp || pos < 0 || pos + size > u8.length) continue;
    const k = texKey(name16(u8, o + 16));
    if (!at.has(k)) at.set(k, [pos, size]);
  }
  const cache = new Map<string, DecodedImage | null>();
  return {
    names: [...at.keys()],
    get(name) {
      const k = texKey(name);
      if (cache.has(k)) return cache.get(k)!;
      const e = at.get(k), r = e ? decodeMiptex(u8, e[0], e[0] + e[1])?.image ?? null : null;
      cache.set(k, r);
      return r;
    },
  };
}
