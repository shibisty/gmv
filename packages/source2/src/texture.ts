// Source 2 textures (vtex_c): header in DATA, mips after the resource (smallest first), LZ4 per mip.
import { lz4Block } from '@gmvjs/codecs';
import { decodeBC45 } from '@gmvjs/core/images/bc45';
import { bc6hToRGBA8, decodeBC6H } from '@gmvjs/core/images/bc6h';
import { decodeBC7 } from '@gmvjs/core/images/bc7';
import { decodeDXT } from '@gmvjs/core/images/dds';
import type { DecodedImage } from '@gmvjs/core/types';
import { readResource } from './resource';

const F = { DXT1: 1, DXT5: 2, I8: 3, RGBA8888: 4, PNG_RGBA: 16, PNG_DXT5: 18, BC6H: 19, BC7: 20, ATI2N: 21, IA88: 22, ATI1N: 27, BGRA8888: 28, R8: 33 } as const;
const BLOCK: Record<number, number> = { 1: 8, 2: 16, 3: 1, 4: 4, 19: 16, 20: 16, 21: 16, 22: 2, 27: 8, 28: 4, 33: 1 };
const COMPRESSED = new Set([1, 2, 19, 20, 21, 27]);
const CUBE = 1 << 4;

export interface VtexInfo { width: number; height: number; depth: number; format: number; mips: number; flags: number }

/** Max texture side used by the viewer: larger mips are skipped (memory for whole maps). */
export const VTEX_MAX_SIDE = 1024;

function mipBytes(format: number, w: number, h: number, faces: number): number {
  if (COMPRESSED.has(format)) return Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * BLOCK[format]! * faces;
  return w * h * (BLOCK[format] ?? 4) * faces;
}

export interface Mip { info: VtexInfo; w: number; h: number; src: Uint8Array; so: number }

/** The biggest mip not larger than maxSide (first face / slice), decompressed. */
export function vtexMip(data: ArrayBuffer | Uint8Array, maxSide: number): Mip {
  const res = readResource(data), u8 = res.u8, dv = res.dv;
  const b = res.block('DATA');
  if (!b) throw new Error('vtex: нет блока DATA');
  const o = b.offset;
  if (dv.getUint16(o, true) !== 1) throw new Error('vtex: неизвестная версия');
  const flags = dv.getUint16(o + 2, true), width = dv.getUint16(o + 20, true), height = dv.getUint16(o + 22, true), depth = Math.max(1, dv.getUint16(o + 24, true));
  const format = u8[o + 26]!, mips = Math.max(1, u8[o + 27]!);
  const info: VtexInfo = { width, height, depth, format, mips, flags };
  // extra data: COMPRESSED_MIP_SIZE (4)
  let compressed: number[] | null = null;
  const exOff = o + 32 + dv.getUint32(o + 32, true), exN = dv.getUint32(o + 36, true);
  for (let i = 0; i < exN && exN < 16; i++) {
    const e = exOff + i * 12, type = dv.getUint32(e, true), d = e + 4 + dv.getUint32(e + 4, true);
    if (type === 4) {
      const method = dv.getUint32(d, true), list = d + 4 + dv.getUint32(d + 4, true), n = dv.getUint32(d + 8, true);
      if (method === 1) { compressed = []; for (let k = 0; k < n; k++) compressed.push(dv.getInt32(list + k * 4, true)); }
      else if (method === 2) throw new Error('vtex: мипы ZSTD не поддерживаются');
    }
  }
  if (format === F.PNG_RGBA || format === F.PNG_DXT5 || format === 15 || format === 17 || format === 29 || format === 30)
    throw new Error('vtex: встроенные PNG/JPEG/WebP пока не поддерживаются');
  if (!(format in BLOCK)) throw new Error('vtex: формат ' + format + ' не поддерживается');
  const faces = (flags & CUBE ? 6 : 1) * depth;
  let want = 0;
  while (want < mips - 1 && Math.max(width >> want, height >> want) > maxSide) want++;
  let p = b.offset + b.size;
  for (let m = mips - 1; m > want; m--) {
    const size = mipBytes(format, Math.max(1, width >> m), Math.max(1, height >> m), faces);
    p += compressed && compressed[m]! < size ? compressed[m]! : size;
  }
  const w = Math.max(1, width >> want), h = Math.max(1, height >> want);
  const size = mipBytes(format, w, h, faces);
  let src: Uint8Array, so = 0;
  if (compressed && compressed[want]! < size) {
    src = new Uint8Array(size);
    lz4Block(u8, p, p + compressed[want]!, src, 0);
  } else { src = u8; so = p; }
  if (so + mipBytes(format, w, h, 1) > src.length) throw new Error('vtex: данные обрезаны');
  return { info, w, h, src, so };
}

/** HDR texture (BC6H) as linear RGB floats, 3 per pixel; null for other formats. */
export function decodeVtexHDR(data: ArrayBuffer | Uint8Array, maxSide = 4096): { width: number; height: number; rgb: Float32Array } | null {
  const m = vtexMip(data, maxSide);
  if (m.info.format !== F.BC6H) return null;
  return { width: m.w, height: m.h, rgb: decodeBC6H(m.src, m.so, m.w, m.h) };
}

/** Decode a vtex_c (first face / slice) into RGBA, at the biggest mip not larger than maxSide. */
export function decodeVtex(data: ArrayBuffer | Uint8Array, maxSide = VTEX_MAX_SIDE): DecodedImage & { info: VtexInfo } {
  const { info, w, h, src, so } = vtexMip(data, maxSide), format = info.format;
  const sdv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  let rgba: Uint8Array;
  switch (format) {
    case F.DXT1: rgba = decodeDXT(sdv, so, w, h, 1); break;
    case F.DXT5: rgba = decodeDXT(sdv, so, w, h, 5); break;
    case F.BC6H: rgba = bc6hToRGBA8(decodeBC6H(src, so, w, h)); break;
    case F.BC7: rgba = decodeBC7(src, so, w, h); break;
    case F.ATI2N: rgba = decodeBC45(src, so, w, h, true); break;
    case F.ATI1N: rgba = decodeBC45(src, so, w, h, false); break;
    case F.RGBA8888: rgba = src.slice(so, so + w * h * 4); break;
    case F.BGRA8888: rgba = src.slice(so, so + w * h * 4); for (let i = 0; i < rgba.length; i += 4) { const t = rgba[i]!; rgba[i] = rgba[i + 2]!; rgba[i + 2] = t; } break;
    case F.I8: case F.R8: rgba = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { const v = src[so + i]!; rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255; } break;
    case F.IA88: rgba = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { const v = src[so + i * 2]!; rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = src[so + i * 2 + 1]!; } break;
    default: throw new Error('vtex: формат ' + format);
  }
  return { width: w, height: h, rgba, info };
}
