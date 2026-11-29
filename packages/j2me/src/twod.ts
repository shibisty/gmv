// 2D content of a Java ME game: pictures (PNG / GIF / JPEG / BMP files, also without extensions, inside packs and
// with the vendors' tweaks) and Gameloft sprites (ASprite: frames and animations), as a sheet (sheet.ts).
import type { Archive, DecodedImage } from '@gmvjs/core/types';
import { aspriteFrame, moduleIndices, readASprite, type ASprite } from './asprite';
import { glResource, isGlLzma, isLzmaAlone, readGlPack, readGlPack32 } from './gameloft';
import { lzmaDecode } from './lzma';
import { mascotBytes } from './mascot';
import { sheetModel, type SheetItem } from './sheet';
import type { Model } from '@gmvjs/core/types';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const isPng = (u: Uint8Array, p = 0) => PNG.every((b, i) => u[p + i] === b);
const isGif = (u: Uint8Array) => u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x38;
const isJpeg = (u: Uint8Array) => u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff;
const isBmp = (u: Uint8Array) => u[0] === 0x42 && u[1] === 0x4d && u.length > 54 && (u[2]! | (u[3]! << 8) | (u[4]! << 16)) <= u.length + 16;
const isASprite = (u: Uint8Array) => u.length > 12 && u[0] === 0xdf && u[1] === 0x03;

/** A picture in the bytes: as is, after a u16 length (Gameloft res/), or a PNG without its signature (Qplaze). */
export function pictureBytes(u: Uint8Array): Uint8Array | null {
  const m = mascotBytes(u).data;
  if (isPng(m) || isGif(m) || isJpeg(m) || isBmp(m)) return m;
  const g = glResource(m);
  if (g !== m && (isPng(g) || isGif(g) || isJpeg(g))) return g;
  if (m.length > 16 && m[0] === 0 && m[1] === 0 && m[2] === 0 && m[3] === 13 && m[4] === 0x49 && m[5] === 0x48 && m[6] === 0x44 && m[7] === 0x52) {
    const out = new Uint8Array(m.length + 8); out.set(PNG); out.set(m, 8); return out;
  }
  return null;
}

/** PNG files inside a container: from the signature to the end of the IEND chunk. */
export function findPngs(u: Uint8Array): Array<{ offset: number; size: number }> {
  const out: Array<{ offset: number; size: number }> = [];
  for (let i = u.indexOf(0x89); i >= 0 && i + 8 <= u.length; i = u.indexOf(0x89, i + 1)) {
    if (!isPng(u, i)) continue;
    let p = i + 8;
    for (;;) {
      if (p + 12 > u.length) break;
      const len = ((u[p]! << 24) | (u[p + 1]! << 16) | (u[p + 2]! << 8) | u[p + 3]!) >>> 0;
      const t = String.fromCharCode(u[p + 4]!, u[p + 5]!, u[p + 6]!, u[p + 7]!);
      p += 12 + len;
      if (t === 'IEND') { out.push({ offset: i, size: p - i }); i = p - 1; break; }
      if (len > u.length) break;
    }
  }
  return out;
}

/** LZMA-unpacked bytes (u32 size in front or raw), or the bytes as they are. */
function unpack(u: Uint8Array): Uint8Array {
  try { if (isGlLzma(u)) return lzmaDecode(u, 4); if (isLzmaAlone(u)) return lzmaDecode(u, 0); } catch { /* not LZMA */ }
  return u;
}

/**
 * Pieces of a file that may hold pictures or sprites: the file (unpacked) and, when it is a pack (u16 or u32
 * offsets), each entry unpacked (Gameloft packs entries one by one with LZMA).
 */
export function pieces(u: Uint8Array): Uint8Array[] {
  const d = unpack(u);
  const entries = d.length > 6 && !isASprite(glResource(d)) ? readGlPack(d) ?? readGlPack32(d) : null;
  if (!entries || entries.length < 1) return [d];
  return entries.filter((e) => e.size > 8).map((e) => unpack(d.subarray(e.offset, e.offset + e.size)));
}

/** Sprites of a file: the file itself, or the entries of a pack (u16 or u32 offsets, LZMA-packed or not). */
export function findASprites(u: Uint8Array): Uint8Array[] {
  return pieces(u).map((x) => glResource(x)).filter(isASprite);
}

/** Seconds of one game tick in Gameloft animation frames (their games run at about 15 frames a second). */
const TICK = 1 / 15;

/** Sheet items of a sprite: each animation as a tile, otherwise each frame as a still. */
export function spriteItems(s: ASprite, label: string, maxFrames = 48): SheetItem[] {
  const out: SheetItem[] = [];
  const cache = new Map<number, ReturnType<typeof aspriteFrame>>();
  const frame = (i: number) => { if (!cache.has(i)) cache.set(i, aspriteFrame(s, i)); return cache.get(i) ?? null; };
  if (s.anims.length) {
    s.anims.forEach((a, ai) => {
      const frames = [];
      for (const af of s.aframes.slice(a.first, a.first + a.count)) {
        const f = frame(af.frame);
        if (f) frames.push({ image: f.image, x: f.x + af.x, y: f.y + af.y, time: Math.max(1, af.time) * TICK });
      }
      if (frames.length) out.push({ label: `${label} · анимация ${ai}`, frames, motion: `${label} · ${ai}` });
    });
  }
  if (!out.length) for (let i = 0; i < Math.min(s.frames.length, maxFrames); i++) { const f = frame(i); if (f) out.push({ label: `${label} · кадр ${i}`, frames: [{ image: f.image, x: 0, y: 0, time: 1 }] }); }
  // tile sets: modules only, no frames
  if (!out.length && s.modules.length) {
    const tiles = moduleSheet(s);
    if (tiles) out.push({ label: `${label} · модули ${s.modules.length}`, frames: [{ image: tiles, x: 0, y: 0, time: 1 }] });
  }
  return out;
}

const MAX_ITEMS = 600;

/** The game's 2D content as a sheet, or null when there is none. */
export async function load2d(arc: Archive, decode: (u: Uint8Array) => Promise<DecodedImage | null>, info: string[] = []): Promise<Model | null> {
  const items: SheetItem[] = [];
  let pictures = 0, sprites = 0, anims = 0;
  const add = (it: SheetItem) => { if (items.length < MAX_ITEMS) items.push(it); };
  for (const e of arc.entries) {
    if (items.length >= MAX_ITEMS) break;
    const p = e.path.toLowerCase();
    if (/\.(class|mid|midi|wav|amr|mp3|mmf|ott|txt|lang|mf|jad)$|^meta-inf\//.test(p) || (e.size ?? 1) < 16) continue;
    let u: Uint8Array;
    try { u = await arc.read(e); } catch { continue; }
    const parts = pieces(u);
    for (const [pi, part] of parts.entries()) {
      if (items.length >= MAX_ITEMS) break;
      const name = parts.length > 1 ? `${e.path} #${pi}` : e.path;
      const pic = pictureBytes(part);
      if (pic) {
        const im = await decode(pic);
        if (im) { add({ label: name, frames: [{ image: im, x: 0, y: 0, time: 1 }] }); pictures++; }
        continue;
      }
      const sp = glResource(part);
      if (isASprite(sp)) {
        try {
          const list = spriteItems(readASprite(sp), name);
          if (list.length) sprites++;
          for (const it of list) { add(it); if (it.frames.length > 1) anims++; }
        } catch { /* not a readable sprite */ }
        continue;
      }
      // pictures packed into a container
      for (const [i, x] of findPngs(part).entries()) {
        const im = await decode(part.subarray(x.offset, x.offset + x.size));
        if (im) { add({ label: `${name} @${x.offset}`, frames: [{ image: im, x: 0, y: 0, time: 1 }] }); pictures++; }
        if (i > 200) break;
      }
    }
  }
  if (!items.length) return null;
  return sheetModel(items, [...info, `2D: картинок ${pictures}, спрайтов Gameloft ${sprites} (анимаций ${anims})${items.length >= MAX_ITEMS ? `, показаны первые ${MAX_ITEMS}` : ''}`]);
}

/** All modules of a sprite side by side in rows (tile sets have no frames), 1 px apart. */
export function moduleSheet(s: ASprite, rowWidth = 256): DecodedImage | null {
  const pal = s.palettes[0];
  if (!pal) return null;
  const place: Array<[number, number, number]> = [];
  let x = 0, y = 0, rowH = 0, w = 0;
  s.modules.forEach((m, i) => {
    if (!m.w || !m.h || !m.data) return;
    if (x && x + m.w > rowWidth) { x = 0; y += rowH + 1; rowH = 0; }
    place.push([i, x, y]); x += m.w + 1; rowH = Math.max(rowH, m.h); w = Math.max(w, x);
  });
  const h = y + rowH;
  if (!place.length || w * h > 2048 * 2048) return null;
  const rgba = new Uint8Array(w * h * 4);
  for (const [i, px, py] of place) {
    const m = s.modules[i]!, idx = moduleIndices(s, i);
    if (!idx) continue;
    for (let yy = 0; yy < m.h; yy++) for (let xx = 0; xx < m.w; xx++) {
      const c = pal[idx[yy * m.w + xx]!] ?? 0, a = (c >>> 24) & 255;
      if (!a) continue;
      const d = ((py + yy) * w + px + xx) * 4;
      rgba[d] = (c >> 16) & 255; rgba[d + 1] = (c >> 8) & 255; rgba[d + 2] = c & 255; rgba[d + 3] = a;
    }
  }
  return { width: w, height: h, rgba };
}
