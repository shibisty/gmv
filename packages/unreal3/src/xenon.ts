// Xbox 360 (Xenon) textures: the GPU keeps them tiled (32×32-block macro tiles) and in big-endian 16/32-bit words.
// Untiling follows XGAddress2DTiledX/Y from the Xbox 360 SDK (the formulas are public: Xenia, UModel, Noesis).

const log2Bpp = (bpp: number): number => (bpp >> 2) + ((bpp >> 1) >> (bpp >> 2));

function tiledX(offset: number, width: number, bpp: number): number {
  const aw = (width + 31) & ~31, lb = log2Bpp(bpp), ob = offset << lb;
  const ot = ((ob & ~4095) >> 3) + ((ob & 1792) >> 2) + (ob & 63);
  const om = ot >> (7 + lb);
  const macroX = (om % (aw >> 5)) << 2;
  const tile = ((((ot >> (5 + lb)) & 2) + (ob >> 6)) & 3);
  const macro = (macroX + tile) << 3;
  const micro = ((((ot >> 1) & ~15) + (ot & 15)) & ((bpp << 3) - 1)) >> lb;
  return macro + micro;
}

function tiledY(offset: number, width: number, bpp: number): number {
  const aw = (width + 31) & ~31, lb = log2Bpp(bpp), ob = offset << lb;
  const ot = ((ob & ~4095) >> 3) + ((ob & 1792) >> 2) + (ob & 63);
  const om = ot >> (7 + lb);
  const macroY = Math.floor(om / (aw >> 5)) << 2;
  const tile = ((ot >> (6 + lb)) & 1) + ((ob & 2048) >> 10);
  const macro = (macroY + tile) << 3;
  const micro = ((((ot & (((bpp << 6) - 1) & ~31)) + ((ot & 15) << 1)) >> (3 + lb)) & ~1);
  return macro + micro + ((ot & 16) >> 4);
}

/**
 * Untile a Xenon surface. w, h — in blocks (texels for uncompressed formats, 4×4 blocks for DXT), bpp — bytes per block;
 * the source is padded to 32×32 blocks (and to 4 KB). swap: 2 — byte-swap 16-bit words (DXT, 16-bit formats), 4 — 32-bit (A8R8G8B8).
 */
export function untileXenon(src: Uint8Array, w: number, h: number, bpp: number, swap: 0 | 2 | 4): Uint8Array {
  // every stored block is placed: 8-bit surfaces narrower than 64 texels span 64 rows of tiles (a 4 KB page)
  const aw = (w + 31) & ~31, out = new Uint8Array(w * h * bpp), n = Math.floor(src.length / bpp);
  for (let i = 0; i < n; i++) {
    const s = i * bpp;
    const tx = tiledX(i, aw, bpp), ty = tiledY(i, aw, bpp);
    if (tx >= w || ty >= h) continue;
    out.set(src.subarray(s, s + bpp), (ty * w + tx) * bpp);
  }
  if (swap === 2) for (let i = 0; i + 1 < out.length; i += 2) { const t = out[i]!; out[i] = out[i + 1]!; out[i + 1] = t; }
  else if (swap === 4) for (let i = 0; i + 3 < out.length; i += 4) { let t = out[i]!; out[i] = out[i + 3]!; out[i + 3] = t; t = out[i + 1]!; out[i + 1] = out[i + 2]!; out[i + 2] = t; }
  return out;
}

/** Position (in blocks) of the i-th stored block of a tiled surface aligned to `width` blocks. */
export const xenonBlockXY = (i: number, width: number, bpp: number): [number, number] => [tiledX(i, width, bpp), tiledY(i, width, bpp)];

