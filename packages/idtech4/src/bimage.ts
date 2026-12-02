// DOOM 3 BFG .bimage: big-endian header (source time i64, magic "BIM\x0a", texture type, format, colour format, width,
// height, mip count), then per image (level, destZ, width, height, dataSize) + data. The first image is the largest mip.
// Formats: RGBA8 / XRGB8, alpha / L8A8 / luminance / intensity, DXT1, DXT5, RGB565. Colour formats of DXT5:
// YCoCg (diffuse maps: Co, Cg, scale, Y — converted as in the BFG shaders) and normal maps (X in alpha, Y in green).
// A coverage map appended after the image (the archive does this for alpha-tested diffuse maps) gives the alpha
// (its green channel).
import { decodeDXT } from '@gmvjs/core/images/dds';
import type { DecodedImage } from '@gmvjs/core/types';

const FMT = { RGBA8: 1, XRGB8: 2, ALPHA: 3, L8A8: 4, LUM8: 5, INT8: 6, DXT1: 7, DXT5: 8, RGB565: 12 } as const;
const CFM_NORMAL = 1, CFM_YCOCG = 2;
const HEADER = 36;

export const isBimage = (u8: Uint8Array, o = 0): boolean => u8[o + 8] === 0x0a && u8[o + 9] === 0x4d && u8[o + 10] === 0x49 && u8[o + 11] === 0x42;

/** Decode the first image (mip 0, first cube face); returns the image and the end of the file's data. */
function decodeOne(dv: DataView, o: number): { img: DecodedImage; end: number } {
  if (dv.byteLength < o + HEADER + 20) throw new Error('.bimage: файл обрезан');
  const u8 = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
  if (!isBimage(u8, o)) throw new Error('Не .bimage (нет сигнатуры BIM)');
  const type = dv.getInt32(o + 12), fmt = dv.getInt32(o + 16), cf = dv.getInt32(o + 20), levels = dv.getInt32(o + 32);
  // skip to the end of all images (cube maps: 6 faces per level)
  let p = o + HEADER, first = -1, w = 0, h = 0;
  for (let i = 0; i < levels * (type === 2 ? 6 : 1); i++) {
    const iw = dv.getInt32(p + 8), ih = dv.getInt32(p + 12), size = dv.getInt32(p + 16);
    if (first < 0) { first = p + 20; w = iw; h = ih; }
    p += 20 + size;
    if (p > dv.byteLength) throw new Error('.bimage: данные за концом файла');
  }
  const n = w * h, out = new Uint8Array(n * 4);
  switch (fmt) {
    case FMT.DXT1: out.set(decodeDXT(dv, first, w, h, 1)); break;
    case FMT.DXT5: out.set(decodeDXT(dv, first, w, h, 5)); break;
    case FMT.RGBA8: case FMT.XRGB8:
      out.set(u8.subarray(first, first + n * 4));
      if (fmt === FMT.XRGB8) for (let i = 3; i < out.length; i += 4) out[i] = 255;
      break;
    case FMT.RGB565:
      for (let i = 0; i < n; i++) {
        const c = dv.getUint16(first + i * 2, true);
        out[i * 4] = ((c >> 11) & 31) * 255 / 31; out[i * 4 + 1] = ((c >> 5) & 63) * 255 / 63; out[i * 4 + 2] = (c & 31) * 255 / 31; out[i * 4 + 3] = 255;
      }
      break;
    case FMT.L8A8:
      for (let i = 0; i < n; i++) { const l = u8[first + i * 2]!; out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = l; out[i * 4 + 3] = u8[first + i * 2 + 1]!; }
      break;
    case FMT.ALPHA: case FMT.LUM8: case FMT.INT8:
      for (let i = 0; i < n; i++) {
        const v = u8[first + i]!;
        out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = fmt === FMT.ALPHA ? 255 : v;
        out[i * 4 + 3] = fmt === FMT.LUM8 ? 255 : v;
      }
      break;
    default: throw new Error(`.bimage: формат ${fmt} не поддерживается`);
  }
  if (fmt === FMT.DXT5 && cf === CFM_YCOCG) {
    for (let i = 0; i < out.length; i += 4) {
      const s = 1 / ((out[i + 2]! / 255) * 31.875 + 1), co = (out[i]! / 255) * s, cg = (out[i + 1]! / 255) * s, y = out[i + 3]! / 255;
      out[i] = clamp(co - cg + y); out[i + 1] = clamp(cg - 0.50196078 * s + y); out[i + 2] = clamp(-co - cg + 1.00392156 * s + y); out[i + 3] = 255;
    }
  } else if (fmt === FMT.DXT5 && cf === CFM_NORMAL) {
    for (let i = 0; i < out.length; i += 4) {
      const x = out[i + 3]! / 127.5 - 1, y = out[i + 1]! / 127.5 - 1, z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
      out[i] = clamp(x * 0.5 + 0.5); out[i + 1] = clamp(y * 0.5 + 0.5); out[i + 2] = clamp(z * 0.5 + 0.5); out[i + 3] = 255;
    }
  }
  return { img: { width: w, height: h, rgba: out }, end: p };
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

export function decodeBimage(buf: ArrayBuffer): DecodedImage {
  const dv = new DataView(buf), { img, end } = decodeOne(dv, 0);
  if (end + HEADER < buf.byteLength && isBimage(new Uint8Array(buf), end)) {
    // coverage map: alpha from its green channel (nearest sample when sizes differ)
    try {
      const cov = decodeOne(dv, end).img;
      for (let y = 0; y < img.height; y++)
        for (let x = 0; x < img.width; x++) {
          const cx = Math.floor((x * cov.width) / img.width), cy = Math.floor((y * cov.height) / img.height);
          img.rgba![(y * img.width + x) * 4 + 3] = cov.rgba![(cy * cov.width + cx) * 4 + 1]!;
        }
    } catch { /* keep opaque */ }
  }
  return img;
}
