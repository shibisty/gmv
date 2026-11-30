// Sega Rally Championship (PC) textures: .TEX — a data-only PE module next to the .MDL.
//   Tracks: two pointers (base relocations at the end of the data) to BPE-packed blocks (u32 packed size, data): the
//     texture memory and the palettes (colour lookup tables), as loaded into VDP1 VRAM on the Saturn.
//   Other modules: raw pairs (u32 size, texture bytes, u32 0, u32 size, palette bytes, u32 0) — one pair per texture
//     table of the .MDL, in order.
// Texture table entries address the memory as VDP1 commands: CMDSRCA·8 (texture), CMDCOLR·8 (palette), CMDSIZE.
// Packed blocks keep the Saturn layout: big-endian RGB555 (bit 15 — opaque), the left pixel in the high nibble; the
// raw pairs were converted for the PC (little-endian, the left pixel in the low nibble). Palette index 0 is transparent
// unless CMDPMOD bit 6 (SPD) is set.
import { bpeDecode } from './bpe';
import type { PeImage } from './pe';

export interface SrTexEntry { pmod: number; colr: number; srca: number; w: number; h: number }
/** saturn: the packed blocks keep the Saturn layout (big-endian colours, left pixel in the high nibble); the raw pairs were
 * converted for the PC (little-endian colours, left pixel in the low nibble). */
export interface SrTexMem { tex: Uint8Array; lut: Uint8Array; saturn: boolean }

/** Texture table: u32 count, u32 0, then 8-byte entries (CMDPMOD, CMDCOLR, CMDSRCA, CMDSIZE). */
export function readTexTable(img: Uint8Array, at: number): SrTexEntry[] {
  const dv = new DataView(img.buffer, img.byteOffset, img.byteLength), n = dv.getUint32(at, true), out: SrTexEntry[] = [];
  for (let i = 0; i < n && i < 4096 && at + 16 + i * 8 <= img.length; i++) {
    const o = at + 8 + i * 8, size = dv.getUint16(o + 6, true);
    out.push({ pmod: dv.getUint16(o, true), colr: dv.getUint16(o + 2, true) * 8, srca: dv.getUint16(o + 4, true) * 8, w: (size >> 8) * 8, h: size & 0xff });
  }
  return out;
}

const bppOf = (pmod: number): number => [4, 4, 8, 8, 8, 16][(pmod >> 3) & 7] ?? 4;

/** Bytes a table needs: texture memory and palettes (relative to their lowest addresses). */
export function tableSpan(t: SrTexEntry[]): { texBase: number; texBytes: number; lutBase: number; lutBytes: number } {
  const used = t.filter((e) => e.w && e.h);
  const texBase = Math.min(...used.map((e) => e.srca)), lutUsed = used.filter((e) => ((e.pmod >> 3) & 7) === 1);
  const lutBase = lutUsed.length ? Math.min(...lutUsed.map((e) => e.colr)) : 0;
  return {
    texBase, texBytes: Math.max(0, ...used.map((e) => e.srca - texBase + (e.w * e.h * bppOf(e.pmod)) / 8)),
    lutBase, lutBytes: lutUsed.length ? Math.max(...lutUsed.map((e) => e.colr - lutBase + 32)) : 0,
  };
}

/** Memory blocks of a .TEX module: packed (tracks) or the raw pairs. */
export function readTexModule(pe: PeImage): { packed: SrTexMem | null; pairs: SrTexMem[] } {
  const { image: img, base, relocs } = pe, dv = new DataView(img.buffer, img.byteOffset, img.byteLength);
  const data = pe.sections.find((s) => s.name === '.data') ?? pe.sections[0]!;
  const ptrs = [...relocs].sort((a, b) => a - b).map((r) => dv.getUint32(r, true) - base);
  if (ptrs.length >= 2) {
    const blk = (p: number) => bpeDecode(img, p + 4, dv.getUint32(p, true));
    return { packed: { tex: blk(ptrs[0]!), lut: blk(ptrs[1]!), saturn: true }, pairs: [] };
  }
  const blocks: Uint8Array[] = [], end = data.va + data.size;
  for (let o = data.va; o + 4 <= end;) {
    const sz = dv.getUint32(o, true);
    if (sz > end - o - 4) break;
    blocks.push(img.subarray(o + 4, o + 4 + sz));
    o += 4 + sz;
    if (o + 4 <= end && dv.getUint32(o, true) === 0) o += 4;
  }
  const pairs: SrTexMem[] = [];
  for (let i = 0; i + 1 < blocks.length; i += 2) pairs.push({ tex: blocks[i]!, lut: blocks[i + 1]!, saturn: false });
  return { packed: null, pairs };
}

const rgb555 = (c: number, out: Uint8Array, i: number, transparent: boolean) => {
  out[i] = ((c & 31) * 255) / 31; out[i + 1] = (((c >> 5) & 31) * 255) / 31; out[i + 2] = (((c >> 10) & 31) * 255) / 31; out[i + 3] = transparent ? 0 : 255;
};

/** One texture as RGBA (addresses relative to the memory blocks). */
export function decodeTexture(e: SrTexEntry, mem: SrTexMem, texBase: number, lutBase: number): { width: number; height: number; rgba: Uint8Array } | null {
  const { w, h } = e, mode = (e.pmod >> 3) & 7, spd = (e.pmod & 0x40) !== 0, so = e.srca - texBase, out = new Uint8Array(w * h * 4);
  if (!w || !h || so < 0) return null;
  const t = mem.tex, l = mem.lut, be = mem.saturn;
  const word = (a: Uint8Array, o: number) => (be ? (a[o]! << 8) | a[o + 1]! : a[o]! | (a[o + 1]! << 8));
  const nib = (p: number) => { const b = t[so + (p >> 1)]!; return (p & 1) === (be ? 1 : 0) ? b & 15 : b >> 4; };
  if (mode === 1) {
    const lo = e.colr - lutBase;
    if (lo < 0 || lo + 32 > l.length || so + (w * h) / 2 > t.length) return null;
    for (let p = 0; p < w * h; p++) {
      const v = nib(p), c = word(l, lo + v * 2);
      rgb555(c, out, p * 4, !spd && v === 0);
    }
  } else if (mode === 5) {
    if (so + w * h * 2 > t.length) return null;
    for (let p = 0; p < w * h; p++) { const c = word(t, so + p * 2); rgb555(c, out, p * 4, !(c & 0x8000)); }
  } else if (mode >= 2 && mode <= 4) {
    // 8-bit modes index the colour RAM, which the files do not carry: shown as grey levels
    if (so + w * h > t.length) return null;
    for (let p = 0; p < w * h; p++) { const v = t[so + p]!; out[p * 4] = out[p * 4 + 1] = out[p * 4 + 2] = v; out[p * 4 + 3] = !spd && !v ? 0 : 255; }
  } else {
    if (so + (w * h) / 2 > t.length) return null;
    for (let p = 0; p < w * h; p++) { const v = nib(p); out[p * 4] = out[p * 4 + 1] = out[p * 4 + 2] = v * 17; out[p * 4 + 3] = !spd && !v ? 0 : 255; }
  }
  return { width: w, height: h, rgba: out };
}
