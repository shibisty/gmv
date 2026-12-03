// PNG lumps (the Doom 64 remaster, ZDoom-style resources): IHDR, PLTE, tRNS, grAb (i32 x, y — the sprite offsets),
// IDAT (zlib), with the five row filters. Indexed images keep their palette indices, so a monster's other palette
// (PALTROO1…) can be applied; grey and RGB(A) images are converted to RGBA. Interlaced images are not supported.
import { inflateZlib } from '@gmvjs/core/codecs/zlib';
import type { DecodedImage } from '@gmvjs/core/types';

export interface PngImage { width: number; height: number; left: number; top: number; image: DecodedImage; indices?: Uint8Array; palette?: Uint8Array; trns?: Uint8Array }

export const isPng = (u8: Uint8Array) => u8.length > 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47;

export async function decodePng(u8: Uint8Array): Promise<PngImage | null> {
  if (!isPng(u8)) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let p = 8, width = 0, height = 0, depth = 8, type = 0, interlace = 0, left = 0, top = 0;
  let palette: Uint8Array | undefined, trns: Uint8Array | undefined;
  const idat: Uint8Array[] = [];
  while (p + 8 <= u8.length) {
    const len = dv.getUint32(p), t = String.fromCharCode(u8[p + 4]!, u8[p + 5]!, u8[p + 6]!, u8[p + 7]!), d = u8.subarray(p + 8, p + 8 + len);
    if (t === 'IHDR') { width = dv.getUint32(p + 8); height = dv.getUint32(p + 12); depth = d[8]!; type = d[9]!; interlace = d[12]!; }
    else if (t === 'PLTE') palette = d.slice();
    else if (t === 'tRNS') trns = d.slice();
    else if (t === 'grAb') { left = dv.getInt32(p + 8); top = dv.getInt32(p + 12); }
    else if (t === 'IDAT') idat.push(d);
    else if (t === 'IEND') break;
    p += 12 + len;
  }
  if (!width || !height || interlace || depth > 8) return null;
  const ch = type === 3 || type === 0 ? 1 : type === 2 ? 3 : type === 4 ? 2 : type === 6 ? 4 : 0;
  if (!ch) return null;
  const all = new Uint8Array(idat.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of idat) { all.set(x, o); o += x.length; }
  const raw = await inflateZlib(all);
  const stride = Math.ceil((width * ch * depth) / 8), bpp = Math.max(1, (ch * depth) >> 3), rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!, src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? rows[dst + x - bpp]! : 0, b = y ? rows[dst - stride + x]! : 0, c = x >= bpp && y ? rows[dst - stride + x - bpp]! : 0;
      let v = raw[src + x] ?? 0;
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      rows[dst + x] = v & 255;
    }
  }
  const sample = (y: number, i: number) => {
    if (depth === 8) return rows[y * stride + i]!;
    const bit = i * depth, byte = rows[y * stride + (bit >> 3)]!;
    return (byte >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
  };
  const rgba = new Uint8Array(width * height * 4);
  if (type === 3) {
    const indices = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) indices[y * width + x] = sample(y, x);
    const img = { width, height, rgba };
    paint(img, indices, palette ?? new Uint8Array(768), trns);
    return { width, height, left, top, image: img, indices, palette, trns };
  }
  const scale = depth < 8 ? 255 / ((1 << depth) - 1) : 1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, s = (k: number) => Math.round(sample(y, x * ch + k) * scale);
      if (ch === 1 || ch === 2) { rgba[i] = rgba[i + 1] = rgba[i + 2] = s(0); rgba[i + 3] = ch === 2 ? s(1) : 255; }
      else { rgba[i] = s(0); rgba[i + 1] = s(1); rgba[i + 2] = s(2); rgba[i + 3] = ch === 4 ? s(3) : 255; }
    }
  return { width, height, left, top, image: { width, height, rgba } };
}

/** Indices through a palette (RGB triples), with tRNS alpha per index. */
export function paint(img: DecodedImage, indices: Uint8Array, palette: Uint8Array, trns?: Uint8Array): void {
  const rgba = img.rgba!;
  for (let i = 0; i < indices.length; i++) {
    const c = indices[i]!;
    rgba[i * 4] = palette[c * 3] ?? 0; rgba[i * 4 + 1] = palette[c * 3 + 1] ?? 0; rgba[i * 4 + 2] = palette[c * 3 + 2] ?? 0;
    rgba[i * 4 + 3] = trns && c < trns.length ? trns[c]! : 255;
  }
}
