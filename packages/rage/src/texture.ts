// RAGE texture dictionary (.ytd and embedded in a drawable): DXT1/3/5, ATI1/ATI2 (BC4/BC5), BC7, A8R8G8B8, L8, A8.
import { decodeDXT } from '@gmvjs/core/images/dds';
import { decodeBC7 } from '@gmvjs/core/images/bc7';
import { decodeBC45 } from '@gmvjs/core/images/bc45';
import type { DecodedImage } from '@gmvjs/core/types';
import type { Resource } from './rsc';

const FOURCC = (s: string) => s.charCodeAt(0) | (s.charCodeAt(1) << 8) | (s.charCodeAt(2) << 16) | (s.charCodeAt(3) << 24);
const DXT1 = FOURCC('DXT1'), DXT3 = FOURCC('DXT3'), DXT5 = FOURCC('DXT5'), ATI1 = FOURCC('ATI1'), ATI2 = FOURCC('ATI2'), BC7 = FOURCC('BC7 ');


export interface RageTexture extends DecodedImage { name: string; format: string }

const fmtName = (f: number) => (f > 0xffff ? String.fromCharCode(f & 255, (f >> 8) & 255, (f >> 16) & 255, f >>> 24).trim() : `D3DFMT ${f}`);

/** Decode a texture at an offset (Texture, 0x90 bytes). maxSide limits the size (a fitting mip is taken). */
export function decodeTexture(r: Resource, t: number, maxSide = 2048): RageTexture {
  const name = r.str(r.ptr(t + 0x28));
  let w = r.u16(t + 0x50), h = r.u16(t + 0x52);
  const fmt = r.u32(t + 0x58), levels = Math.max(1, r.u8at(t + 0x5d));
  let p = r.ptr(t + 0x70);
  if (!p) throw new Error(`${name}: нет данных`);
  const block = fmt === DXT1 || fmt === ATI1 ? 8 : fmt === DXT3 || fmt === DXT5 || fmt === ATI2 || fmt === BC7 ? 16 : 0;
  const bpp = fmt === 21 || fmt === 22 || fmt === 32 ? 4 : fmt === 50 || fmt === 28 ? 1 : 0;
  if (!block && !bpp) throw new Error(`${name}: формат ${fmtName(fmt)} не поддержан`);
  const size = (a: number, b: number) => (block ? Math.max(1, (a + 3) >> 2) * Math.max(1, (b + 3) >> 2) * block : a * b * bpp);
  for (let l = 1; l < levels && Math.max(w, h) > maxSide; l++) { p += size(w, h); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
  if (p + size(w, h) > r.u8.length) throw new Error(`${name}: данные за пределами ресурса`);
  let rgba: Uint8Array;
  if (fmt === DXT1 || fmt === DXT3 || fmt === DXT5) rgba = decodeDXT(new DataView(r.u8.buffer, r.u8.byteOffset + p), 0, w, h, fmt === DXT1 ? 1 : fmt === DXT3 ? 3 : 5);
  else if (fmt === ATI1 || fmt === ATI2) rgba = decodeBC45(r.u8, p, w, h, fmt === ATI2);
  else if (fmt === BC7) rgba = decodeBC7(r.u8, p, w, h);
  else {
    rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      if (bpp === 4) {
        const b = r.u8[p + i * 4]!, g = r.u8[p + i * 4 + 1]!, rr = r.u8[p + i * 4 + 2]!, a = r.u8[p + i * 4 + 3]!;
        if (fmt === 32) { rgba[i * 4] = b; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = rr; } else { rgba[i * 4] = rr; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; }
        rgba[i * 4 + 3] = fmt === 22 ? 255 : a;
      } else { const v = r.u8[p + i]!; if (fmt === 28) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 255; rgba[i * 4 + 3] = v; } else { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255; } }
    }
  }
  return { name, width: w, height: h, rgba, format: fmtName(fmt) };
}

/** All dictionary textures at an offset (TextureDictionary: 0x30 = texture list). */
export function readTextureDictionary(r: Resource, at = 0): { textures: RageTexture[]; errors: string[] } {
  const textures: RageTexture[] = [], errors: string[] = [];
  for (const t of r.ptrList(at + 0x30)) {
    if (!t) continue;
    try { textures.push(decodeTexture(r, t)); } catch (e) { errors.push((e as Error).message); }
  }
  return { textures, errors };
}
