// PlayStation 2 Graphics Synthesizer local memory (4 MB): textures are uploaded with GIF IMAGE transfers in one pixel
// format (often PSMCT16 or PSMCT32 to speed up the transfer) and sampled in another (PSMT4 / PSMT8 with a CLUT), so
// unswizzling = writing through the transfer format's address function and reading through the texture's.
// Address functions: pages of 32 blocks of 256 bytes; the block order in a page and the pixel order in a block
// (columns) are bit interleavings, written here as formulas.

export const PSMCT32 = 0, PSMCT24 = 1, PSMCT16 = 2, PSMCT16S = 10, PSMT8 = 0x13, PSMT4 = 0x14;

/** Word order in an 8×8 PSMCT32 block (also the base of the other formats' columns). */
const col32 = (x: number, y: number): number => (y >> 1) * 16 + (y & 1) * 2 + (x >> 1) * 4 + (x & 1);
/** Block order in a page: 8 × 4 blocks (PSMCT32, PSMT8) and 4 × 8 blocks (PSMCT16, PSMT4). */
const blk32 = (x: number, y: number): number => (x & 1) | ((y & 1) << 1) | ((x & 2) << 1) | ((y & 2) << 2) | ((x & 4) << 2);
const blk16 = (x: number, y: number): number => (y & 1) | ((x & 1) << 1) | ((y & 2) << 1) | ((x & 2) << 2) | ((y & 4) << 2);
/** Halfword in a 16×8 PSMCT16 block. */
const col16 = (x: number, y: number): number => 2 * col32(x & 7, y) + (x >> 3);
/** Byte in a 16×16 PSMT8 block: 4 columns of 16×4; every other row pair is shifted by half a column. */
function col8(x: number, y: number): number {
  const xx = (x & 7) ^ ((((y >> 2) ^ (y >> 1)) & 1) << 2);
  return (y >> 2) * 64 + col32(xx, y & 1) * 4 + ((y >> 1) & 1) + (x >> 3) * 2;
}
/** Nibble in a 32×16 PSMT4 block. */
function col4(x: number, y: number): number {
  const xx = (x & 7) ^ ((((y >> 2) ^ (y >> 1)) & 1) << 2);
  return (y >> 2) * 128 + col32(xx, y & 1) * 8 + ((y >> 1) & 1) + (x >> 3) * 2;
}

/** Byte address (×2 for PSMT4: a nibble address) of pixel (x, y) of a buffer at block bp, width bw (in 64 pixels). */
export function gsAddr(psm: number, bp: number, bw: number, x: number, y: number): number {
  switch (psm) {
    case PSMCT32: case PSMCT24: {
      const page = (y >> 5) * bw + (x >> 6);
      return (((bp + page * 32 + blk32((x >> 3) & 7, (y >> 3) & 3)) * 64 + col32(x & 7, y & 7)) * 4) & 0x3fffff;
    }
    case PSMCT16: case PSMCT16S: {
      const page = (y >> 6) * bw + (x >> 6);
      return (((bp + page * 32 + blk16((x >> 4) & 3, (y >> 3) & 7)) * 128 + col16(x & 15, y & 7)) * 2) & 0x3fffff;
    }
    case PSMT8: {
      const page = (y >> 6) * (bw >> 1 || 1) + (x >> 7);
      return ((bp + page * 32 + blk32((x >> 4) & 7, (y >> 4) & 3)) * 256 + col8(x & 15, y & 15)) & 0x3fffff;
    }
    case PSMT4: {
      const page = (y >> 7) * (bw >> 1 || 1) + (x >> 7);
      return ((bp + page * 32 + blk16((x >> 5) & 3, (y >> 4) & 7)) * 512 + col4(x & 31, y & 15)) & 0x7fffff;
    }
  }
  throw new Error(`GS: формат пикселей 0x${psm.toString(16)} не поддерживается`);
}

export const bitsOf = (psm: number): number => (psm === PSMCT32 ? 32 : psm === PSMCT24 ? 24 : psm === PSMCT16 || psm === PSMCT16S ? 16 : psm === PSMT8 ? 8 : psm === PSMT4 ? 4 : 0);

export interface GsUpload { dbp: number; dbw: number; dpsm: number; dx: number; dy: number; w: number; h: number }

export class GsMemory {
  readonly mem = new Uint8Array(4 << 20);
  /** Registers set through A+D (BITBLTBUF 0x50, TRXPOS 0x51, TRXREG 0x52…): [low, high] 32-bit halves. */
  readonly regs = new Map<number, [number, number]>();
  readonly uploads: GsUpload[] = [];

  write(psm: number, bp: number, bw: number, x: number, y: number, v: number): void {
    const m = this.mem, a = gsAddr(psm, bp, bw, x, y);
    switch (psm) {
      case PSMCT32: m[a] = v; m[a + 1] = v >>> 8; m[a + 2] = v >>> 16; m[a + 3] = v >>> 24; break;
      case PSMCT24: m[a] = v; m[a + 1] = v >>> 8; m[a + 2] = v >>> 16; break;
      case PSMCT16: case PSMCT16S: m[a] = v; m[a + 1] = v >>> 8; break;
      case PSMT8: m[a] = v; break;
      case PSMT4: { const b = a >> 1; m[b] = a & 1 ? (m[b]! & 0x0f) | (v << 4) : (m[b]! & 0xf0) | (v & 15); break; }
    }
  }

  read(psm: number, bp: number, bw: number, x: number, y: number): number {
    const m = this.mem, a = gsAddr(psm, bp, bw, x, y);
    switch (psm) {
      case PSMCT32: return (m[a]! | (m[a + 1]! << 8) | (m[a + 2]! << 16) | (m[a + 3]! << 24)) >>> 0;
      case PSMCT24: return m[a]! | (m[a + 1]! << 8) | (m[a + 2]! << 16);
      case PSMCT16: case PSMCT16S: return m[a]! | (m[a + 1]! << 8);
      case PSMT8: return m[a]!;
      default: { const b = m[a >> 1]!; return a & 1 ? b >> 4 : b & 15; }
    }
  }

  /** Host → local transfer with the current BITBLTBUF / TRXPOS / TRXREG. */
  upload(data: Uint8Array, off: number, len: number): void {
    const bb = this.regs.get(0x50) ?? [0, 0], pos = this.regs.get(0x51) ?? [0, 0], reg = this.regs.get(0x52) ?? [0, 0];
    const u: GsUpload = { dbp: bb[1] & 0x3fff, dbw: (bb[1] >>> 16) & 0x3f, dpsm: (bb[1] >>> 24) & 0x3f, dx: pos[1] & 0x7ff, dy: (pos[1] >>> 16) & 0x7ff, w: reg[0] & 0xfff, h: reg[1] & 0xfff };
    const bits = bitsOf(u.dpsm);
    if (!bits) throw new Error(`GS: передача в формате 0x${u.dpsm.toString(16)}`);
    const n = Math.min(u.w * u.h, Math.floor((len * 8) / bits));
    for (let i = 0; i < n; i++) {
      const x = u.dx + (i % u.w), y = u.dy + Math.floor(i / u.w);
      let v: number;
      if (bits === 32) { const p = off + i * 4; v = (data[p]! | (data[p + 1]! << 8) | (data[p + 2]! << 16) | (data[p + 3]! << 24)) >>> 0; }
      else if (bits === 24) { const p = off + i * 3; v = data[p]! | (data[p + 1]! << 8) | (data[p + 2]! << 16); }
      else if (bits === 16) { const p = off + i * 2; v = data[p]! | (data[p + 1]! << 8); }
      else if (bits === 8) v = data[off + i]!;
      else { const b = data[off + (i >> 1)]!; v = i & 1 ? b >> 4 : b & 15; }
      this.write(u.dpsm, u.dbp, u.dbw, x, y, v);
    }
    this.uploads.push(u);
  }

  /** GIF packets: PACKED A+D register writes and IMAGE transfers (other modes stop the run). */
  runGif(data: Uint8Array, off: number, end: number): void {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    end = Math.min(end, data.length);
    let o = off;
    while (o + 16 <= end) {
      const o0 = o, lo = dv.getUint32(o, true), hi = dv.getUint32(o + 4, true), regs0 = dv.getUint32(o + 8, true);
      o += 16;
      const nloop = lo & 0x7fff, flg = (hi >>> 26) & 3, nreg = (hi >>> 28) & 15 || 16;
      if (flg === 0) {
        // PACKED: only A+D (0xe) descriptors are expected in texture uploads
        for (let i = 0; i < nloop * nreg; i++, o += 16) {
          if (o + 16 > end) return;
          const r = i % nreg, desc = (r < 8 ? regs0 >>> (r * 4) : dv.getUint32(o0 + 12, true) >>> ((r - 8) * 4)) & 15;
          if (desc !== 0xe) continue;
          this.regs.set(dv.getUint8(o + 8), [dv.getUint32(o, true), dv.getUint32(o + 4, true)]);
        }
      } else if (flg === 2) {
        const n = Math.min(nloop * 16, end - o);
        this.upload(data, o, n);
        o += nloop * 16;
      } else return;
    }
  }
}

/** PS2 alpha: 0x80 = opaque. */
const a2 = (a: number): number => Math.min(255, a * 2);

/** Reads a texture (TEX0 fields) as RGBA; CLUT of 16 (8×2) or 256 (16×16) entries, at a position in its buffer (CSM1: in 256-colour CLUTs entries 8-15 and 16-23 of every 32 swap). */
export function readTexture(gs: GsMemory, t: { tbp: number; tbw: number; psm: number; w: number; h: number; cbp: number; cpsm: number; /** CLUT position in its buffer (pixels) and buffer width. */ cx?: number; cy?: number; cbw?: number }): Uint8Array {
  const { w, h } = t, out = new Uint8Array(w * h * 4);
  const col = (v: number, psm: number): [number, number, number, number] =>
    psm === PSMCT16 || psm === PSMCT16S
      ? [((v & 31) * 255) / 31, (((v >> 5) & 31) * 255) / 31, (((v >> 10) & 31) * 255) / 31, v & 0x8000 ? 255 : 0]
      : [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, psm === PSMCT24 ? 255 : a2(v >>> 24)];
  let pal: Array<[number, number, number, number]> | null = null;
  if (t.psm === PSMT4 || t.psm === PSMT8) {
    const n = t.psm === PSMT8 ? 256 : 16, cw = n === 256 ? 16 : 8;
    pal = [];
    for (let i = 0; i < n; i++) {
      const j = n === 256 ? (i & 0xe7) | ((i & 8) << 1) | ((i & 16) >> 1) : i;
      pal.push(col(gs.read(t.cpsm, t.cbp, t.cbw ?? 1, (t.cx ?? 0) + (j % cw), (t.cy ?? 0) + Math.floor(j / cw)), t.cpsm));
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = gs.read(t.psm, t.tbp, t.tbw || 1, x, y), c = pal ? pal[v]! : col(v, t.psm), p = (y * w + x) * 4;
    out[p] = c[0]; out[p + 1] = c[1]; out[p + 2] = c[2]; out[p + 3] = c[3];
  }
  return out;
}
