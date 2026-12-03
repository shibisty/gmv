// Wolfenstein 3D engine data files (id Software, 1992; Spear of Destiny 1992):
//   MAPHEAD.ext  u16 RLEW tag, i32 offsets of 100 maps in GAMEMAPS (0 / -1: none)
//   GAMEMAPS.ext per map: i32 plane offsets ×3, u16 plane lengths ×3, u16 width, height, char name[16];
//                a plane is Carmack-compressed (CAL_CarmackExpand) RLEW data (CA_RLEWexpand) of width×height u16
//   VSWAP.ext    u16 chunks, sprite start, sound start; u32 offsets; u16 lengths. Walls: 64×64 bytes column by
//                column; sprites: t_compshape (left/right column, column offsets, posts of (end·2, source, start·2)).
import type { DecodedImage } from '@gmvjs/core/types';

export interface WolfMap { index: number; name: string; width: number; height: number; walls: Uint16Array; objects: Uint16Array }

const u16 = (u8: Uint8Array, o: number) => u8[o]! | (u8[o + 1]! << 8);
const i32 = (u8: Uint8Array, o: number) => (u8[o]! | (u8[o + 1]! << 8) | (u8[o + 2]! << 16) | (u8[o + 3]! << 24));

export function readMapHead(u8: Uint8Array): { tag: number; offsets: number[] } {
  if (u8.length < 6) throw new Error('MAPHEAD слишком короткий');
  const offsets: number[] = [];
  for (let i = 0; i < 100 && 2 + i * 4 + 4 <= u8.length; i++) offsets.push(i32(u8, 2 + i * 4));
  return { tag: u16(u8, 0), offsets };
}

/** CAL_CarmackExpand: words; 0xA7nn near copy (byte offset back in words), 0xA8nn far copy (word offset from start). */
export function carmackExpand(src: Uint8Array, start: number, end: number, words: number): Uint16Array {
  const out = new Uint16Array(words);
  let p = start, d = 0;
  while (d < words && p + 1 < end) {
    const ch = u16(src, p);
    p += 2;
    const hi = ch >> 8, count = ch & 0xff;
    if (hi === 0xa7 || hi === 0xa8) {
      if (!count) { out[d++] = (ch & 0xff00) | src[p++]!; continue; }
      let from: number;
      if (hi === 0xa7) { from = d - src[p++]!; }
      else { from = u16(src, p); p += 2; }
      for (let i = 0; i < count && d < words; i++) out[d++] = out[from + i] ?? 0;
    } else out[d++] = ch;
  }
  return out;
}

/** CA_RLEWexpand: tag, count, value runs. */
export function rlewExpand(src: Uint16Array, from: number, words: number, tag: number): Uint16Array {
  const out = new Uint16Array(words);
  let s = from, d = 0;
  while (d < words && s < src.length) {
    const v = src[s++]!;
    if (v === tag) { const n = src[s++]!, val = src[s++]!; for (let i = 0; i < n && d < words; i++) out[d++] = val; }
    else out[d++] = v;
  }
  return out;
}

function readPlane(gm: Uint8Array, off: number, len: number, words: number, tag: number): Uint16Array {
  const expanded = u16(gm, off); // bytes after Carmack
  const car = carmackExpand(gm, off + 2, off + len, expanded >> 1);
  return rlewExpand(car, 1, words, tag); // car[0] = bytes after RLEW
}

export function readMaps(maphead: Uint8Array, gamemaps: Uint8Array): WolfMap[] {
  const { tag, offsets } = readMapHead(maphead), out: WolfMap[] = [];
  offsets.forEach((o, index) => {
    if (o <= 0 || o + 38 > gamemaps.length) return;
    const p0 = i32(gamemaps, o), p1 = i32(gamemaps, o + 4), l0 = u16(gamemaps, o + 12), l1 = u16(gamemaps, o + 14);
    const width = u16(gamemaps, o + 18), height = u16(gamemaps, o + 20);
    let name = '';
    for (let i = 0; i < 16 && gamemaps[o + 22 + i]; i++) name += String.fromCharCode(gamemaps[o + 22 + i]!);
    if (!width || !height || width > 256 || height > 256) return;
    const words = width * height;
    try {
      out.push({ index, name: name.trim(), width, height, walls: readPlane(gamemaps, p0, l0, words, tag), objects: readPlane(gamemaps, p1, l1, words, tag) });
    } catch { /* skip a broken map */ }
  });
  return out;
}

export interface Vswap { chunks: number; spriteStart: number; soundStart: number; page(i: number): Uint8Array | null }

export function readVswap(u8: Uint8Array): Vswap {
  if (u8.length < 6) throw new Error('VSWAP слишком короткий');
  const chunks = u16(u8, 0), spriteStart = u16(u8, 2), soundStart = u16(u8, 4);
  if (!chunks || spriteStart > chunks || soundStart > chunks || 6 + chunks * 6 > u8.length) throw new Error('Не VSWAP');
  return {
    chunks, spriteStart, soundStart,
    page(i) {
      if (i < 0 || i >= chunks) return null;
      const off = i32(u8, 6 + i * 4) >>> 0, len = u16(u8, 6 + chunks * 4 + i * 2);
      return off && len && off + len <= u8.length ? u8.subarray(off, off + len) : null;
    },
  };
}

const rgbaOf = (pal: Uint8Array | null, c: number, out: Uint8Array, o: number) => {
  if (pal) { out[o] = pal[c * 3]!; out[o + 1] = pal[c * 3 + 1]!; out[o + 2] = pal[c * 3 + 2]!; }
  else out[o] = out[o + 1] = out[o + 2] = c;
  out[o + 3] = 255;
};

/** A wall page: 64 columns of 64 bytes. */
export function wallImage(page: Uint8Array, pal: Uint8Array | null): DecodedImage {
  const rgba = new Uint8Array(64 * 64 * 4);
  for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) rgbaOf(pal, page[x * 64 + y] ?? 0, rgba, (y * 64 + x) * 4);
  return { width: 64, height: 64, rgba };
}

/** A sprite page (t_compshape) as a 64×64 image with transparency. */
export function spriteImage(page: Uint8Array, pal: Uint8Array | null): DecodedImage {
  const rgba = new Uint8Array(64 * 64 * 4);
  const left = u16(page, 0), right = u16(page, 2);
  for (let x = left; x <= right && x < 64; x++) {
    let p = u16(page, 4 + (x - left) * 2);
    for (let guard = 0; guard < 64 && p + 6 <= page.length; guard++, p += 6) {
      const end = u16(page, p) >> 1;
      if (!end) break;
      const src = (u16(page, p + 2) << 16) >> 16, start = u16(page, p + 4) >> 1;
      for (let y = start; y < end && y < 64; y++) { const c = page[src + y]; if (c !== undefined) rgbaOf(pal, c, rgba, (y * 64 + x) * 4); }
    }
  }
  return { width: 64, height: 64, rgba };
}
