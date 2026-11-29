// Gameloft sprites (ASprite / BSprite; Asphalt 3 `res/*.tex`, `.bsprite` of many Gameloft games), as the games' own
// loader reads them (little-endian):
//   u16 version, u32 flags, u16 modules + per module [x y: s8 (flag 0x2) or s16 (0x20)] w h (u8, or u16 with 0x10);
//   u16 frame modules × 4 (module, x, y, flags; with flag 0x400: u8, s16, s16, u8); u16 frames × 4 (count, —, first u16)
//   + 4 bytes of bounds each; u16 animation frames × 5; u16 animations × 4;
//   flag 0x1000000: u16 palette format, u8 palettes, u8 colours (0 = 256), palettes; u16 encoding; per module u16
//   size + data. Asphalt 3 `.tex` files have a u16 length in front.
import type { DecodedImage } from '@gmvjs/core/types';

export interface ASprite {
  flags: number;
  modules: Array<{ w: number; h: number; data: Uint8Array | null }>;
  /** Frame modules: module index, offset, flags. */
  fmodules: Array<{ module: number; x: number; y: number; flags: number }>;
  frames: Array<{ first: number; count: number }>;
  /** Animation frames: frame index, duration in game ticks, offset, flags. */
  aframes: Array<{ frame: number; time: number; x: number; y: number; flags: number }>;
  /** Animations: their animation frames. */
  anims: Array<{ first: number; count: number }>;
  palettes: number[][];
  encoding: number;
}

/** ASprite pixel encodings. */
export const ENCODING = { I2: 0x0200, I4: 0x0400, I16: 0x1600, I256: 0x5602, I64RLE: 0x64f0, I127RLE: 0x27f1, I256RLE: 0x56f2 } as const;

export function readASprite(b: Uint8Array): ASprite {
  // Asphalt 3 `.tex`: a u16 length in front (the version is 0x03DF and follows)
  if (b.length > 4 && (b[0]! | (b[1]! << 8)) === b.length - 2 && !(b[0] === 0xdf && b[1] === 0x03)) b = b.subarray(2);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 2;
  const need = (n: number) => { if (p + n > b.length) throw new Error('ASprite: файл обрезан'); };
  const u8 = () => { need(1); return b[p++]!; };
  const s8 = () => (u8() << 24) >> 24;
  const u16 = () => { need(2); const v = dv.getUint16(p, true); p += 2; return v; };
  const s16 = () => { need(2); const v = dv.getInt16(p, true); p += 2; return v; };
  need(4);
  const flags = dv.getUint32(p, true); p += 4;
  const nm = u16();
  if (nm > 4096) throw new Error('ASprite: слишком много модулей');
  const modules: ASprite['modules'] = [];
  for (let i = 0; i < nm; i++) {
    if (flags & 2) { s8(); s8(); }
    if (flags & 0x20) { s16(); s16(); }
    const w = flags & 0x10 ? u16() : u8(), h = flags & 0x10 ? u16() : u8();
    modules.push({ w, h, data: null });
  }
  const nfm = u16(), fmodules: ASprite['fmodules'] = [];
  for (let i = 0; i < nfm; i++) {
    if (flags & 0x400) fmodules.push({ module: u8(), x: s16(), y: s16(), flags: u8() });
    else fmodules.push({ module: u8(), x: s8(), y: s8(), flags: u8() });
  }
  const nf = u16(), frames: ASprite['frames'] = [];
  for (let i = 0; i < nf; i++) { const count = u8(); u8(); frames.push({ count, first: u16() }); }
  p += nf * 4;
  const naf = u16(), aframes: ASprite['aframes'] = [];
  for (let i = 0; i < naf; i++) aframes.push({ frame: u8(), time: u8(), x: s8(), y: s8(), flags: u8() });
  const nan = u16(), anims: ASprite['anims'] = [];
  for (let i = 0; i < nan; i++) { const count = u8(); u8(); anims.push({ count, first: u16() }); }
  const palettes: number[][] = [];
  let encoding = 0;
  if (nm && flags & 0x1000000) {
    const fmt = u16(), np = u8();
    let nc = u8();
    if (!nc) nc = 256;
    for (let k = 0; k < np; k++) {
      const pal: number[] = [];
      for (let c = 0; c < nc; c++) {
        if (fmt === 0x8888) { need(4); pal.push(dv.getUint32(p, true)); p += 4; continue; }
        const v = u16();
        if (fmt === 0x4444) pal.push(((((v >> 12) & 15) * 17) << 24) | ((((v >> 8) & 15) * 17) << 16) | ((((v >> 4) & 15) * 17) << 8) | ((v & 15) * 17));
        else if (fmt === 0x5515) pal.push(((v & 0x8000 ? 255 : 0) << 24) | (((v >> 10) & 31) << 19) | (((v >> 5) & 31) << 11) | ((v & 31) << 3));
        else if (fmt === 0x6505) pal.push(((v === 0xf81f ? 0 : 255) << 24) | ((v >> 11) << 19) | (((v >> 5) & 63) << 10) | ((v & 31) << 3));
        else throw new Error(`ASprite: формат палитры 0x${fmt.toString(16)} не поддержан`);
      }
      palettes.push(pal);
    }
    encoding = u16();
    for (const m of modules) { const n = u16(); need(n); m.data = b.subarray(p, p + n); p += n; }
  }
  return { flags, modules, fmodules, frames, aframes, anims, palettes, encoding };
}

/** Palette indices of a module's pixels (row by row), or null for an unknown encoding. */
export function moduleIndices(s: ASprite, mi: number): Uint8Array | null {
  const m = s.modules[mi];
  if (!m?.data) return null;
  const d = m.data, n = m.w * m.h, out = new Uint8Array(n), nc = s.palettes[0]?.length ?? 256;
  let o = 0, p = 0;
  switch (s.encoding) {
    case ENCODING.I64RLE: {
      let bits = 0, mask = 1;
      for (let v = nc - 1; v; v >>= 1) { mask <<= 1; bits++; }
      mask--;
      while (o < n && p < d.length) { const x = d[p++]!; const c = x & mask; for (let k = (x >> bits) + 1; k > 0 && o < n; k--) out[o++] = c; }
      break;
    }
    case ENCODING.I127RLE:
      while (o < n && p < d.length) { const x = d[p++]!; if (x > 127) { const c = d[p++]!; for (let k = x - 128; k > 0 && o < n; k--) out[o++] = c; } else out[o++] = x; }
      break;
    case ENCODING.I256RLE:
      while (o < n && p < d.length) { const x = d[p++]!; if (x > 127) { for (let k = x - 128; k > 0 && o < n; k--) out[o++] = d[p++]!; } else { const c = d[p++]!; for (let k = x; k > 0 && o < n; k--) out[o++] = c; } }
      break;
    case ENCODING.I256:
      out.set(d.subarray(0, n));
      break;
    case ENCODING.I16: case ENCODING.I4: case ENCODING.I2: {
      const bpp = s.encoding === ENCODING.I16 ? 4 : s.encoding === ENCODING.I4 ? 2 : 1, per = 8 / bpp, mask = (1 << bpp) - 1;
      while (o < n && p < d.length) { const x = d[p++]!; for (let k = 0; k < per && o < n; k++) out[o++] = (x >> (8 - bpp * (k + 1))) & mask; }
      break;
    }
    default: return null;
  }
  return out;
}

/** A frame (by default the first) drawn into an RGBA image; null when the sprite has no pixel data. */
export function aspriteImage(s: ASprite, frame = 0, palette = 0): DecodedImage | null {
  return aspriteFrame(s, frame, palette)?.image ?? null;
}

/** A frame drawn into an RGBA image with its top-left corner in sprite coordinates (y down). */
export function aspriteFrame(s: ASprite, frame = 0, palette = 0): { image: DecodedImage; x: number; y: number } | null {
  const f = s.frames[frame], pal = s.palettes[palette] ?? s.palettes[0];
  if (!f || !pal || !f.count) return null;
  const parts = s.fmodules.slice(f.first, f.first + f.count).filter((fm) => s.modules[fm.module]);
  if (!parts.length) return null;
  let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
  for (const fm of parts) { const m = s.modules[fm.module]!; x0 = Math.min(x0, fm.x); y0 = Math.min(y0, fm.y); x1 = Math.max(x1, fm.x + m.w); y1 = Math.max(y1, fm.y + m.h); }
  const width = x1 - x0, height = y1 - y0;
  if (width <= 0 || height <= 0 || width * height > 2048 * 2048) return null;
  const rgba = new Uint8Array(width * height * 4);
  for (const fm of parts) {
    const m = s.modules[fm.module]!, idx = moduleIndices(s, fm.module);
    if (!idx) return null;
    const fx = fm.flags & 1, fy = fm.flags & 2;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      const c = pal[idx[y * m.w + x]!] ?? 0, a = (c >>> 24) & 255;
      if (!a) continue;
      const tx = fm.x - x0 + (fx ? m.w - 1 - x : x), ty = fm.y - y0 + (fy ? m.h - 1 - y : y), d = (ty * width + tx) * 4;
      rgba[d] = (c >> 16) & 255; rgba[d + 1] = (c >> 8) & 255; rgba[d + 2] = c & 255; rgba[d + 3] = a;
    }
  }
  return { image: { width, height, rgba }, x: x0, y: y0 };
}
