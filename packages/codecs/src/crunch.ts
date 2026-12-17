// Crunch (crnlib .crn): DXT textures compressed with palettes of endpoints and selectors and Huffman codes.
// Own dependency-free implementation after the format of crn_decomp.h (crnlib 1.04, public domain / zlib).
// Used by 4A Engine (Metro: Last Light *.512c / *.1024c) and older Unity builds.
// Header (big-endian): 'Hx', u16 header size, u16 crc, u32 data size, u16 crc, u16 width, u16 height, u8 levels, u8 faces,
// u8 format, u16 flags, u32 reserved, u32 userdata ×2, palettes (u24 offset, u24 size, u16 count) for color endpoints,
// color selectors, alpha endpoints, alpha selectors; u16 tables size, u24 tables offset, u32 level offsets.

export type CrunchFormat = 'DXT1' | 'DXT3' | 'DXT5' | 'DXT5A' | 'DXN';

export interface CrunchInfo { width: number; height: number; levels: number; faces: number; format: CrunchFormat; formatId: number }

const FORMATS: Record<number, CrunchFormat> = { 0: 'DXT1', 1: 'DXT3', 2: 'DXT5', 3: 'DXT5', 4: 'DXT5', 5: 'DXT5', 6: 'DXT5', 7: 'DXN', 8: 'DXN', 9: 'DXT5A' };

export const isCrunch = (u: Uint8Array): boolean => u.length > 74 && u[0] === 0x48 && u[1] === 0x78;

const be16 = (u: Uint8Array, p: number) => (u[p]! << 8) | u[p + 1]!;
const be24 = (u: Uint8Array, p: number) => (u[p]! << 16) | (u[p + 1]! << 8) | u[p + 2]!;
const be32 = (u: Uint8Array, p: number) => ((u[p]! << 24) | (u[p + 1]! << 16) | (u[p + 2]! << 8) | u[p + 3]!) >>> 0;

export function crunchInfo(u: Uint8Array): CrunchInfo {
  if (!isCrunch(u)) throw new Error('Crunch: нет сигнатуры Hx');
  const formatId = u[18]!, format = FORMATS[formatId];
  if (!format) throw new Error(`Crunch: формат ${formatId} не поддерживается`);
  return { width: be16(u, 12), height: be16(u, 14), levels: u[16]!, faces: u[17]!, format, formatId };
}

class Bits {
  private p: number;
  private buf = 0;
  private n = 0;
  constructor(private u: Uint8Array, start: number, private end: number) { this.p = start; }
  private fill(k: number) {
    while (this.n < k) {
      const c = this.p < this.end ? this.u[this.p++]! : 0;
      this.n += 8;
      this.buf = (this.buf | (c << (32 - this.n))) >>> 0;
    }
  }
  get(k: number): number {
    if (!k) return 0;
    this.fill(k);
    const r = this.buf >>> (32 - k);
    this.buf = k === 32 ? 0 : (this.buf << k) >>> 0;
    this.n -= k;
    return r;
  }
  /** Decode a symbol of a canonical Huffman model (codes read MSB-first). */
  decode(m: Huff): number {
    if (m.single >= 0) { this.get(m.singleLen); return m.single; }
    this.fill(16);
    for (let len = 1; len <= 16; len++) {
      const code = this.buf >>> (32 - len), first = m.first[len]!, cnt = m.count[len]!;
      if (code - first < cnt) {
        this.buf = (this.buf << len) >>> 0;
        this.n -= len;
        return m.sorted[m.offset[len]! + code - first]!;
      }
    }
    throw new Error('Crunch: неверный код Хаффмана');
  }
}

interface Huff { count: Int32Array; first: Int32Array; offset: Int32Array; sorted: Int32Array; single: number; singleLen: number }

function huff(sizes: ArrayLike<number>): Huff {
  const count = new Int32Array(17), first = new Int32Array(17), offset = new Int32Array(17);
  let used = 0, last = -1;
  for (let i = 0; i < sizes.length; i++) if (sizes[i]) { count[sizes[i]!]!++; used++; last = i; }
  const sorted = new Int32Array(Math.max(used, 1));
  let code = 0, k = 0;
  for (let len = 1; len <= 16; len++) {
    first[len] = code; offset[len] = k;
    k += count[len]!;
    code = (code + count[len]!) << 1;
  }
  const next = offset.slice();
  for (let i = 0; i < sizes.length; i++) if (sizes[i]) sorted[next[sizes[i]!]!++] = i;
  // one used symbol: crnlib still spends its code bits
  return { count, first, offset, sorted, single: used === 1 ? last : -1, singleLen: used === 1 ? sizes[last]! : 0 };
}

const MOST_PROBABLE = [17, 18, 19, 20, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15, 16];

function readModel(b: Bits): Huff {
  const total = b.get(14);
  if (!total) return huff([]);
  const lens = new Uint8Array(21), n = b.get(5);
  if (n < 1 || n > 21) throw new Error('Crunch: неверная таблица длин кодов');
  for (let i = 0; i < n; i++) lens[MOST_PROBABLE[i]!] = b.get(3);
  const dm = huff(lens), sizes = new Uint8Array(total);
  for (let ofs = 0; ofs < total;) {
    const c = b.decode(dm);
    if (c <= 16) sizes[ofs++] = c;
    else if (c === 17) ofs += b.get(3) + 3;
    else if (c === 18) ofs += b.get(7) + 11;
    else {
      const len = c === 19 ? b.get(2) + 3 : b.get(6) + 7;
      if (!ofs || ofs + len > total) throw new Error('Crunch: неверный повтор длин кодов');
      const prev = sizes[ofs - 1]!;
      for (let k = 0; k < len; k++) sizes[ofs++] = prev;
    }
  }
  return huff(sizes);
}

const TILES: Array<[number, number[]]> = [[1, [0, 0, 0, 0]], [2, [0, 0, 1, 1]], [2, [0, 1, 0, 1]], [3, [0, 0, 1, 2]], [3, [1, 2, 0, 0]], [3, [0, 1, 0, 2]], [3, [1, 0, 2, 0]], [4, [0, 1, 2, 3]]];
const DXT1_FROM_LINEAR = [0, 2, 3, 1], DXT5_FROM_LINEAR = [0, 2, 3, 4, 5, 6, 7, 1];

/** Decode levels of a .crn into raw DXT blocks (face 0): one Uint8Array per mip level, largest first. */
export function crunchDecode(u: Uint8Array, maxLevels = Infinity): { info: CrunchInfo; levels: Uint8Array[] } {
  const info = crunchInfo(u), hsize = be16(u, 2), dataSize = be32(u, 6);
  const pal = (o: number) => ({ ofs: be24(u, o), size: be24(u, o + 3), num: be16(u, o + 6) });
  const ce = pal(33), cs = pal(41), ae = pal(49), as = pal(57), tablesSize = be16(u, 65), tablesOfs = be24(u, 67);
  const isDxt1 = info.format === 'DXT1', hasAlpha = info.format === 'DXT5' || info.format === 'DXT5A';
  const hasColor = info.format === 'DXT1' || info.format === 'DXT5';
  if (info.format === 'DXT3' || info.format === 'DXN') throw new Error(`Crunch: ${info.format} не поддерживается`);
  // tables
  const tb = new Bits(u, tablesOfs, tablesOfs + tablesSize);
  const chunkDm = readModel(tb);
  let epDm0: Huff | null = null, selDm0: Huff | null = null, epDm1: Huff | null = null, selDm1: Huff | null = null;
  if (ce.num) { epDm0 = readModel(tb); selDm0 = readModel(tb); }
  if (ae.num) { epDm1 = readModel(tb); selDm1 = readModel(tb); }
  // color endpoints: deltas of 5:6:5 components
  const colorEp = new Uint32Array(ce.num);
  if (ce.num) {
    const b = new Bits(u, ce.ofs, ce.ofs + ce.size), d0 = readModel(b), d1 = readModel(b);
    let a = 0, bb = 0, c = 0, d = 0, e = 0, f = 0;
    for (let i = 0; i < ce.num; i++) {
      a = (a + b.decode(d0)) & 31; bb = (bb + b.decode(d1)) & 63; c = (c + b.decode(d0)) & 31;
      d = (d + b.decode(d0)) & 31; e = (e + b.decode(d1)) & 63; f = (f + b.decode(d0)) & 31;
      colorEp[i] = (c | (bb << 5) | (a << 11) | (f << 16) | (e << 21) | (d << 27)) >>> 0;
    }
  }
  const colorSel = new Uint32Array(cs.num);
  if (cs.num) {
    const b = new Bits(u, cs.ofs, cs.ofs + cs.size), dm = readModel(b), cur = new Int32Array(16);
    for (let i = 0; i < cs.num; i++) {
      for (let j = 0; j < 8; j++) {
        const sym = b.decode(dm);
        cur[j * 2] = (cur[j * 2]! + (sym % 7) - 3) & 3;
        cur[j * 2 + 1] = (cur[j * 2 + 1]! + Math.floor(sym / 7) - 3) & 3;
      }
      let v = 0;
      for (let k = 0; k < 16; k++) v |= DXT1_FROM_LINEAR[cur[k]!]! << (k * 2);
      colorSel[i] = v >>> 0;
    }
  }
  const alphaEp = new Uint16Array(ae.num);
  if (ae.num) {
    const b = new Bits(u, ae.ofs, ae.ofs + ae.size), dm = readModel(b);
    let a = 0, c = 0;
    for (let i = 0; i < ae.num; i++) { a = (a + b.decode(dm)) & 255; c = (c + b.decode(dm)) & 255; alphaEp[i] = a | (c << 8); }
  }
  const alphaSel = new Uint8Array(as.num * 6);
  if (as.num) {
    const b = new Bits(u, as.ofs, as.ofs + as.size), dm = readModel(b), cur = new Int32Array(16);
    for (let i = 0; i < as.num; i++) {
      for (let j = 0; j < 8; j++) {
        const sym = b.decode(dm);
        cur[j * 2] = (cur[j * 2]! + (sym % 15) - 7) & 7;
        cur[j * 2 + 1] = (cur[j * 2 + 1]! + Math.floor(sym / 15) - 7) & 7;
      }
      // 16 × 3 bits little-endian into 6 bytes
      let lo = 0, hi = 0;
      for (let k = 0; k < 16; k++) { const s = DXT5_FROM_LINEAR[cur[k]!]!, bit = k * 3; if (bit < 24) lo |= s << bit; else hi |= s << (bit - 24); if (bit < 24 && bit + 3 > 24) hi |= s >> (24 - bit); }
      const o = i * 6;
      alphaSel[o] = lo & 255; alphaSel[o + 1] = (lo >> 8) & 255; alphaSel[o + 2] = (lo >> 16) & 255;
      alphaSel[o + 3] = hi & 255; alphaSel[o + 4] = (hi >> 8) & 255; alphaSel[o + 5] = (hi >> 16) & 255;
    }
  }
  const blockBytes = isDxt1 || info.format === 'DXT5A' ? 8 : 16;
  const out: Uint8Array[] = [];
  const nLevels = Math.min(info.levels, maxLevels);
  for (let level = 0; level < nLevels; level++) {
    const ofs = be32(u, 70 + level * 4), end = level + 1 < info.levels ? be32(u, 74 + level * 4) : hsize + dataSize;
    const w = Math.max(1, info.width >> level), h = Math.max(1, info.height >> level);
    const bx = (w + 3) >> 2, by = (h + 3) >> 2, cx = (bx + 1) >> 1, cy = (by + 1) >> 1;
    const dst = new Uint8Array(bx * by * blockBytes), dv = new DataView(dst.buffer);
    const b = new Bits(u, ofs, Math.min(end, u.length));
    let enc = 1, pce = 0, pcs = 0, pae = 0, pas = 0;
    const cEp = [0, 0, 0, 0], aEp = [0, 0, 0, 0];
    const wrap = (v: number, n: number) => (v >= n ? v - n : v);
    for (let y = 0; y < cy; y++) {
      const rev = (y & 1) === 1;
      for (let i = 0; i < cx; i++) {
        const x = rev ? cx - 1 - i : i;
        if (enc === 1) enc = b.decode(chunkDm) | 512;
        const t = TILES[enc & 7]!;
        enc >>>= 3;
        const [nt, tiles] = t;
        if (hasAlpha) for (let k = 0; k < nt; k++) { pae = wrap(pae + b.decode(epDm1!), ae.num); aEp[k] = alphaEp[pae]!; }
        if (hasColor) for (let k = 0; k < nt; k++) { pce = wrap(pce + b.decode(epDm0!), ce.num); cEp[k] = colorEp[pce]!; }
        for (let q = 0; q < 4; q++) {
          const X = x * 2 + (q & 1), Y = y * 2 + (q >> 1), vis = X < bx && Y < by;
          let o = (Y * bx + X) * blockBytes;
          if (hasAlpha) {
            pas = wrap(pas + b.decode(selDm1!), as.num);
            if (vis) { const ep = aEp[tiles[q]!]!; dst[o] = ep & 255; dst[o + 1] = ep >> 8; dst.set(alphaSel.subarray(pas * 6, pas * 6 + 6), o + 2); }
            o += 8;
          }
          if (hasColor) {
            pcs = wrap(pcs + b.decode(selDm0!), cs.num);
            if (vis) { dv.setUint32(o, cEp[tiles[q]!]!, true); dv.setUint32(o + 4, colorSel[pcs]!, true); }
          }
        }
      }
    }
    out.push(dst);
  }
  return { info, levels: out };
}
