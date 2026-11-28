// Synthetic Mascot Capsule V3 files: MBAC (v3 plain, v4 bit-packed), MTRA, 8-bit BMP.
import { Bin } from './bin';

class Bits {
  out: number[] = []; acc = 0; n = 0;
  put(v: number, bits: number) { this.acc |= (v & ((1 << bits) - 1)) << this.n; this.n += bits; while (this.n >= 8) { this.out.push(this.acc & 255); this.acc >>>= 8; this.n -= 8; } return this; }
  flush() { if (this.n) { this.out.push(this.acc & 255); this.acc = 0; this.n = 0; } return Uint8Array.from(this.out.splice(0)); }
}

/**
 * Two bones: bone 0 (root, identity, 3 vertices of a triangle) and bone 1 (child, translated +100 X, 4 vertices of a
 * quad). One textured triangle (bone 0) and one textured quad (bone 1).
 */
export function makeMbac(version: 3 | 4 = 3): Uint8Array {
  const b = new Bin();
  b.ascii('MB').u8(version).u8(0);
  const verts = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]];
  if (version === 4) b.u8(2).u8(0).u8(2).u8(1);
  b.u16(7).u16(1).u16(1).u16(2);
  if (version === 3) {
    for (const v of verts) b.i16(v[0]!).i16(v[1]!).i16(v[2]!);
    b.u16(0).u16(0).u16(1).u16(2).u8(0).u8(0).u8(16).u8(0).u8(0).u8(16);
    b.u16(1).u16(3).u16(4).u16(6).u16(5).u8(0).u8(0).u8(16).u8(0).u8(0).u8(16).u8(16).u8(16);
  } else {
    // vertex format 2: one chunk of 7 vertices, 8-bit components (type 0)
    const w = new Bits();
    w.put(6, 6).put(0, 2);
    for (const v of verts) for (const c of v) w.put(c, 8);
    b.bytes(w.flush());
    // polygon format 2: material bits, index bits, then bit-packed polygons with 7-bit UVs
    b.u8(4).u8(3);
    const p = new Bits();
    p.put(1, 4).put(0, 3).put(1, 3).put(2, 3); for (const t of [0, 0, 16, 0, 0, 16]) p.put(t, 7);
    p.put(0, 4).put(3, 3).put(4, 3).put(6, 3).put(5, 3); for (const t of [0, 0, 16, 0, 0, 16, 16, 16]) p.put(t, 7);
    b.bytes(p.flush());
  }
  const bone = (count: number, parent: number, tx: number) => { b.u16(count).i16(parent); for (const v of [4096, 0, 0, tx, 0, 4096, 0, 0, 0, 0, 4096, 0]) b.i16(v); };
  bone(3, -1, 0);
  bone(4, 0, 100);
  return b.toU8();
}

/** One action of 10 frames: bone 0 identity, bone 1 type 6 translating 0 → 50 on Y and pointing its Z axis to +Z. */
export function makeMtra(): Uint8Array {
  const b = new Bin();
  b.ascii('MT').u8(3).u8(0).u16(1).u16(2);
  for (let i = 0; i < 8; i++) b.u16(0);
  b.i32(0);
  b.u16(10);
  b.u8(1);
  b.u8(6).u16(2).u16(0).i16(0).i16(0).i16(0).u16(10).i16(0).i16(50).i16(0).u16(1).u16(0).i16(0).i16(0).i16(4096).u16(1).u16(0).i16(0);
  return b.toU8();
}

/** 8-bit BMP (v3 header, bottom-up), 2×2: indices 0 1 / 2 3 (top row first), palette i → (i·10, i·20, i·30). */
export function makeBmp8(): Uint8Array {
  const b = new Bin(), pal = 256 * 4, raster = 14 + 40 + pal;
  b.ascii('BM').u32(raster + 8).u32(0).u32(raster);
  b.u32(40).i32(2).i32(2).u16(1).u16(8).u32(0).u32(8).i32(0).i32(0).u32(256).u32(0);
  for (let i = 0; i < 256; i++) b.u8((i * 30) & 255).u8((i * 20) & 255).u8((i * 10) & 255).u8(0);
  b.u8(2).u8(3).u8(0).u8(0); // bottom row, padded to 4
  b.u8(0).u8(1).u8(0).u8(0); // top row
  return b.toU8();
}
