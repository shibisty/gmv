// BC4 (ATI1, one channel) and BC5 (ATI2, two channels: normal map XY, Z is reconstructed) to RGBA8.

/** DXT5 alpha block (BC4): 8 bytes -> 16 values. */
function bc4Block(u8: Uint8Array, p: number, out: Uint8Array) {
  const a0 = u8[p]!, a1 = u8[p + 1]!, lut = [a0, a1, 0, 0, 0, 0, 0, 0];
  if (a0 > a1) for (let i = 1; i <= 6; i++) lut[i + 1] = ((7 - i) * a0 + i * a1) / 7 | 0;
  else { for (let i = 1; i <= 4; i++) lut[i + 1] = ((5 - i) * a0 + i * a1) / 5 | 0; lut[6] = 0; lut[7] = 255; }
  let bits = 0, nb = 0, q = p + 2;
  for (let i = 0; i < 16; i++) {
    if (nb < 3) { bits |= u8[q++]! << nb; nb += 8; }
    out[i] = lut[bits & 7]!;
    bits >>>= 3; nb -= 3;
  }
}
/** BC4 → grey, BC5 (two) → normal: R, G from the blocks, B = Z. */
export function decodeBC45(u8: Uint8Array, off: number, w: number, h: number, two: boolean): Uint8Array {
  const out = new Uint8Array(w * h * 4), r = new Uint8Array(16), g = new Uint8Array(16), bw = (w + 3) >> 2, bh = (h + 3) >> 2;
  let p = off;
  for (let by = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++) {
      bc4Block(u8, p, r); p += 8;
      if (two) { bc4Block(u8, p, g); p += 8; }
      for (let i = 0; i < 16; i++) {
        const x = bx * 4 + (i & 3), y = by * 4 + (i >> 2);
        if (x >= w || y >= h) continue;
        const o = (y * w + x) * 4;
        if (two) { out[o] = r[i]!; out[o + 1] = g[i]!; const nx = r[i]! / 127.5 - 1, ny = g[i]! / 127.5 - 1; out[o + 2] = Math.round((Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) * 0.5 + 0.5) * 255); }
        else out[o] = out[o + 1] = out[o + 2] = r[i]!;
        out[o + 3] = 255;
      }
    }
  return out;
}
