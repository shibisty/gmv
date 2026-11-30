// PlayStation TIM images: u32 0x10, u32 flags (bits 0–1: 4 / 8 / 16 / 24 bpp, bit 3: has a CLUT), then the CLUT
// block and the image block — each: u32 length, u16 x, y (VRAM position), u16 width (in 16-bit words), height.
// Colours are 15-bit (r, g, b by 5 bits, bit 15 — semi-transparency); the colour 0x0000 is not drawn by the GPU.
// A 4-bit CLUT block may hold several palettes (rows of 16 colours): models pick a row per polygon.

export interface Tim {
  bpp: 4 | 8 | 16 | 24;
  /** Size in pixels. */
  width: number; height: number;
  /** VRAM position of the image (in 16-bit words) and of the CLUT. */
  x: number; y: number; clutX: number; clutY: number;
  /** Palettes: rows of the CLUT block (16 or 256 colours each). */
  cluts: Uint16Array[];
  data: Uint8Array;
}

export function parseTim(u8: Uint8Array): Tim {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 8 || dv.getUint32(0, true) !== 0x10) throw new Error('не TIM (нет сигнатуры 0x10)');
  const flags = dv.getUint32(4, true), mode = flags & 3, bpp = ([4, 8, 16, 24] as const)[mode]!;
  let o = 8;
  const cluts: Uint16Array[] = [];
  let clutX = 0, clutY = 0;
  if (flags & 8) {
    const len = dv.getUint32(o, true), cw = dv.getUint16(o + 8, true), ch = dv.getUint16(o + 10, true);
    clutX = dv.getUint16(o + 4, true); clutY = dv.getUint16(o + 6, true);
    // the palette size follows the depth: 16 colours for 4 bpp, 256 for 8 bpp (a row may hold several palettes)
    const per = bpp === 4 ? 16 : 256, all = new Uint16Array(cw * ch);
    for (let i = 0; i < all.length && o + 12 + i * 2 + 2 <= u8.length; i++) all[i] = dv.getUint16(o + 12 + i * 2, true);
    for (let p = 0; p + per <= all.length; p += per) cluts.push(all.subarray(p, p + per));
    o += len;
  }
  const len = dv.getUint32(o, true), x = dv.getUint16(o + 4, true), y = dv.getUint16(o + 6, true), w = dv.getUint16(o + 8, true), h = dv.getUint16(o + 10, true);
  const width = bpp === 4 ? w * 4 : bpp === 8 ? w * 2 : bpp === 16 ? w : Math.floor((w * 2) / 3);
  const data = u8.subarray(o + 12, Math.min(u8.length, o + len));
  return { bpp, width, height: h, x, y, clutX, clutY, cluts, data };
}

/** 15-bit colour → RGBA; 0x0000 is transparent (as the GPU draws textures). */
function put(out: Uint8Array, i: number, c: number, alpha0: boolean): void {
  out[i] = ((c & 31) * 255) / 31; out[i + 1] = (((c >> 5) & 31) * 255) / 31; out[i + 2] = (((c >> 10) & 31) * 255) / 31;
  out[i + 3] = alpha0 && c === 0 ? 0 : 255;
}

/** Decode with palette `clut` (row of the CLUT block). */
export function decodeTim(t: Tim, clut = 0, alpha0 = true): { width: number; height: number; rgba: Uint8Array } {
  const { width: w, height: h, data } = t, out = new Uint8Array(w * h * 4);
  const pal = t.cluts[Math.min(clut, t.cluts.length - 1)] ?? null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (t.bpp === 4) { const row = (w >> 1); const b = data[y * row + (x >> 1)] ?? 0; const v = x & 1 ? b >> 4 : b & 15; put(out, i, pal ? pal[v]! : v * 0x0842, alpha0); }
    else if (t.bpp === 8) { const v = data[y * w + x] ?? 0; put(out, i, pal ? pal[v]! : (v >> 3) * 0x421, alpha0); }
    else if (t.bpp === 16) { const o = (y * w + x) * 2; put(out, i, (data[o] ?? 0) | ((data[o + 1] ?? 0) << 8), alpha0); }
    else { const row = Math.ceil((w * 3) / 2) * 2, o = y * row + x * 3; out[i] = data[o] ?? 0; out[i + 1] = data[o + 1] ?? 0; out[i + 2] = data[o + 2] ?? 0; out[i + 3] = 255; }
  }
  return { width: w, height: h, rgba: out };
}
