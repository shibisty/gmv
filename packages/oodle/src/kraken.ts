// Oodle Kraken decompression — a TypeScript port of the Kraken part of ooz (github.com/powzix/ooz, © Powzix,
// GNU General Public License v3 or later). This package is therefore GPL-3.0-or-later, unlike the rest of gmv.
//
// A Kraken stream is a series of 256 KB blocks, each made of quanta: 128 KB chunks of literals / commands / offsets /
// lengths, each stream entropy-coded (raw, tANS, Huffman with 1 or 3 interleaved streams, RLE, or recursively split),
// then LZ runs that combine them. Mermaid, Selkie and Leviathan are not ported yet.

export class OodleError extends Error {}
const fail = (what: string): never => { throw new OodleError(`Oodle: ${what}`); };

// ---------------------------------------------------------------- bit readers

/** MSB-first bit reader keeping at least 24 bits in `bits` (forwards from p, or backwards towards end). */
interface BitReader { buf: Uint8Array; p: number; end: number; bits: number; bitpos: number }

const newReader = (buf: Uint8Array, p: number, end: number): BitReader => { const b = { buf, p, end, bits: 0, bitpos: 24 }; refill(b); return b; };
const newReaderB = (buf: Uint8Array, p: number, end: number): BitReader => { const b = { buf, p, end, bits: 0, bitpos: 24 }; refillB(b); return b; };

function refill(b: BitReader): void {
  while (b.bitpos > 0) {
    b.bits = (b.bits | ((b.p < b.end ? b.buf[b.p]! : 0) << b.bitpos)) >>> 0;
    b.bitpos -= 8;
    b.p++;
  }
}
function refillB(b: BitReader): void {
  while (b.bitpos > 0) {
    b.p--;
    b.bits = (b.bits | ((b.p >= b.end ? b.buf[b.p]! : 0) << b.bitpos)) >>> 0;
    b.bitpos -= 8;
  }
}
function readBitNoRefill(b: BitReader): number { const r = b.bits >>> 31; b.bits = (b.bits << 1) >>> 0; b.bitpos += 1; return r; }
function readBit(b: BitReader): number { refill(b); return readBitNoRefill(b); }
function readBitsNoRefill(b: BitReader, n: number): number { const r = b.bits >>> (32 - n); b.bits = n === 32 ? 0 : (b.bits << n) >>> 0; b.bitpos += n; return r; }
function readBitsNoRefillZero(b: BitReader, n: number): number { const r = (b.bits >>> 1) >>> (31 - n); b.bits = n === 32 ? 0 : (b.bits << n) >>> 0; b.bitpos += n; return r; }
function readMoreThan24(b: BitReader, n: number, back: boolean): number {
  let rv: number;
  if (n <= 24) rv = readBitsNoRefillZero(b, n);
  else {
    rv = (readBitsNoRefill(b, 24) << (n - 24)) >>> 0;
    if (back) refillB(b); else refill(b);
    rv = (rv + readBitsNoRefill(b, n - 24)) >>> 0;
  }
  if (back) refillB(b); else refill(b);
  return rv;
}
const clz = (x: number) => Math.clz32(x);
const bsr = (x: number) => 31 - Math.clz32(x);
const rotl = (x: number, n: number) => (n & 31 ? ((x << n) | (x >>> (32 - n))) >>> 0 : x >>> 0);

function readDistance(b: BitReader, v: number, back: boolean): number {
  let rv: number;
  if (v < 0xf0) {
    const n = (v >> 4) + 4, w = rotl(b.bits | 1, n), m = ((2 << n) - 1) >>> 0;
    b.bitpos += n;
    b.bits = (w & ~m) >>> 0;
    rv = (((w & m) << 4) >>> 0) + (v & 0xf) - 248;
  } else {
    const n = v - 0xf0 + 4, w = rotl(b.bits | 1, n), m = ((2 << n) - 1) >>> 0;
    b.bitpos += n;
    b.bits = (w & ~m) >>> 0;
    rv = 8322816 + (((w & m) << 12) >>> 0);
    if (back) refillB(b); else refill(b);
    rv += b.bits >>> 20;
    b.bitpos += 12;
    b.bits = (b.bits << 12) >>> 0;
  }
  if (back) refillB(b); else refill(b);
  return rv >>> 0;
}

function readLength(b: BitReader, back: boolean): number {
  if (!b.bits) return -1;
  let n = clz(b.bits);
  if (n > 12) return -1;
  b.bitpos += n;
  b.bits = (b.bits << n) >>> 0;
  if (back) refillB(b); else refill(b);
  n += 7;
  b.bitpos += n;
  const rv = (b.bits >>> (32 - n)) - 64;
  b.bits = (b.bits << n) >>> 0;
  if (back) refillB(b); else refill(b);
  return rv;
}

/** Position of a forward reader in bytes (the byte holding its next bit). */
const fwdPos = (b: BitReader) => b.p - ((24 - b.bitpos) >> 3);

// ---------------------------------------------------------------- Huffman tables

const CODE_PREFIX_ORG = [0x0, 0x0, 0x2, 0x6, 0xe, 0x1e, 0x3e, 0x7e, 0xfe, 0x1fe, 0x2fe, 0x3fe];
const REV11 = new Uint16Array(2048);
for (let i = 0; i < 2048; i++) { let r = 0; for (let k = 0; k < 11; k++) if (i & (1 << k)) r |= 1 << (10 - k); REV11[i] = r; }

function readCodeLengthsOld(b: BitReader, syms: Uint8Array, prefix: number[]): number {
  if (readBitNoRefill(b)) {
    let sym = 0, numSymbols = 0, avgBitsX4 = 32;
    const forced = readBitsNoRefill(b, 2);
    const thres = (1 << (31 - (20 >>> forced))) >>> 0;
    let skip = readBit(b) === 1;
    for (;;) {
      if (!skip) {
        if (!(b.bits & 0xff000000)) return -1;
        sym += readBitsNoRefill(b, 2 * (clz(b.bits) + 1)) - 2 + 1;
        if (sym >= 256) break;
      }
      skip = false;
      refill(b);
      if (!(b.bits & 0xff000000)) return -1;
      let n = readBitsNoRefill(b, 2 * (clz(b.bits) + 1)) - 2 + 1;
      if (sym + n > 256) return -1;
      refill(b);
      numSymbols += n;
      do {
        if (b.bits < thres) return -1;
        const lz = clz(b.bits);
        const v = readBitsNoRefill(b, lz + forced + 1) + ((lz - 1) << forced);
        const codelen = (-(v & 1) ^ (v >>> 1)) + ((avgBitsX4 + 2) >> 2);
        if (codelen < 1 || codelen > 11) return -1;
        avgBitsX4 = codelen + ((3 * avgBitsX4 + 2) >> 2);
        refill(b);
        syms[prefix[codelen]!++] = sym++;
      } while (--n);
      if (sym === 256) break;
    }
    return sym === 256 && numSymbols >= 2 ? numSymbols : -1;
  }
  const numSymbols = readBitsNoRefill(b, 8);
  if (numSymbols === 0) return -1;
  if (numSymbols === 1) syms[0] = readBitsNoRefill(b, 8);
  else {
    const codelenBits = readBitsNoRefill(b, 3);
    if (codelenBits > 4) return -1;
    for (let i = 0; i < numSymbols; i++) {
      refill(b);
      const sym = readBitsNoRefill(b, 8), codelen = readBitsNoRefillZero(b, codelenBits) + 1;
      if (codelen > 11) return -1;
      syms[prefix[codelen]!++] = sym;
    }
  }
  return numSymbols;
}

function readFluff(b: BitReader, numSymbols: number): number {
  if (numSymbols === 256) return 0;
  let x = 257 - numSymbols;
  if (x > numSymbols) x = numSymbols;
  x *= 2;
  const y = bsr(x - 1) + 1;
  const v = b.bits >>> (32 - y), z = (1 << y) - x;
  if ((v >>> 1) >= z) { b.bits = (b.bits << y) >>> 0; b.bitpos += y; return v - z; }
  b.bits = (b.bits << (y - 1)) >>> 0; b.bitpos += y - 1;
  return v >>> 1;
}

/** A byte-position bit reader for the Golomb-Rice parts (bitpos = bits already used in buf[p], from the MSB). */
interface BitReader2 { buf: Uint8Array; p: number; end: number; bitpos: number }

/** Values = runs of 0 bits ended by a 1 bit. */
function decodeRiceLengths(dst: Uint8Array, size: number, br: BitReader2): boolean {
  let { p, bitpos } = br;
  const buf = br.buf;
  if (p >= br.end) return false;
  let count = 0, i = 0;
  while (i < size) {
    if (p >= br.end) return false;
    const bit = (buf[p]! >> (7 - bitpos)) & 1;
    if (++bitpos === 8) { bitpos = 0; p++; }
    if (bit) { dst[i++] = count; count = 0; } else count++;
  }
  br.p = p; br.bitpos = bitpos;
  return true;
}

function decodeRiceBits(dst: Uint8Array, size: number, bitcount: number, br: BitReader2): boolean {
  if (!bitcount) return true;
  const total = br.bitpos + bitcount * size;
  if (((total + 7) >> 3) > br.end - br.p) return false;
  let p = br.p, bitpos = br.bitpos;
  const buf = br.buf;
  for (let i = 0; i < size; i++) {
    let v = 0;
    for (let k = 0; k < bitcount; k++) {
      v = (v << 1) | ((buf[p]! >> (7 - bitpos)) & 1);
      if (++bitpos === 8) { bitpos = 0; p++; }
    }
    dst[i] = (dst[i]! << bitcount) + v;
  }
  br.p = br.p + (total >> 3); br.bitpos = total & 7;
  return true;
}

interface HuffRange { symbol: number; num: number }

function convertToRanges(ranges: HuffRange[], numSymbols: number, P: number, symlen: Uint8Array, at: number, b: BitReader): number {
  const numRanges = P >> 1;
  let symIdx = 0, v: number;
  if (P & 1) {
    refill(b);
    v = symlen[at++]!;
    if (v >= 8) return -1;
    symIdx = readBitsNoRefill(b, v + 1) + (1 << (v + 1)) - 1;
  }
  let used = 0;
  for (let i = 0; i < numRanges; i++) {
    refill(b);
    v = symlen[at]!;
    if (v >= 9) return -1;
    const num = readBitsNoRefillZero(b, v) + (1 << v);
    v = symlen[at + 1]!;
    if (v >= 8) return -1;
    const space = readBitsNoRefill(b, v + 1) + (1 << (v + 1)) - 1;
    ranges[i] = { symbol: symIdx, num };
    used += num;
    symIdx += num + space;
    at += 2;
  }
  if (symIdx >= 256 || used >= numSymbols || symIdx + numSymbols - used > 256) return -1;
  ranges[numRanges] = { symbol: symIdx, num: numSymbols - used };
  return numRanges + 1;
}

/** Switch a bit reader to the Rice reader and back. */
function toRice(b: BitReader): BitReader2 {
  return { buf: b.buf, p: b.p - ((24 - b.bitpos + 7) >>> 3), end: b.end, bitpos: (b.bitpos - 24) & 7 };
}
function fromRice(b: BitReader, br: BitReader2): void {
  b.bitpos = 24; b.p = br.p; b.bits = 0;
  refill(b);
  b.bits = (b.bits << br.bitpos) >>> 0;
  b.bitpos += br.bitpos;
}

function readCodeLengthsNew(b: BitReader, syms: Uint8Array, prefix: number[]): number {
  const forced = readBitsNoRefill(b, 2), numSymbols = readBitsNoRefill(b, 8) + 1;
  const fluff = readFluff(b, numSymbols);
  const codeLen = new Uint8Array(512 + 16);
  const br = toRice(b);
  if (!decodeRiceLengths(codeLen, numSymbols + fluff, br)) return -1;
  codeLen.fill(0, numSymbols + fluff, numSymbols + fluff + 16);
  if (!decodeRiceBits(codeLen, numSymbols, forced, br)) return -1;
  fromRice(b, br);
  let running = 0x1e;
  for (let i = 0; i < numSymbols; i++) {
    let v = codeLen[i]!;
    v = -(v & 1) ^ (v >>> 1);
    const cl = v + (running >> 2) + 1;
    if (cl < 1 || cl > 11) return -1;
    codeLen[i] = cl;
    running += v;
  }
  const ranges: HuffRange[] = [];
  const n = convertToRanges(ranges, numSymbols, fluff, codeLen, numSymbols, b);
  if (n <= 0) return -1;
  let cp = 0;
  for (let i = 0; i < n; i++) {
    let sym = ranges[i]!.symbol, k = ranges[i]!.num;
    do syms[prefix[codeLen[cp++]!]!++] = sym++; while (--k);
  }
  return numSymbols;
}

/** Lookup by the next 11 bits, LSB first (the bit order of the Huffman streams). */
interface Lut { len: Uint8Array; sym: Uint8Array }

function makeLut(prefix: number[], syms: Uint8Array): Lut | null {
  const len = new Uint8Array(2048), sym = new Uint8Array(2048);
  let slot = 0;
  for (let i = 1; i < 11; i++) {
    const start = CODE_PREFIX_ORG[i]!, count = prefix[i]! - start;
    if (!count) continue;
    const step = 1 << (11 - i), total = count << (11 - i);
    if (slot + total > 2048) return null;
    for (let j = 0; j < count; j++) for (let k = 0; k < step; k++) { const s = slot + j * step + k; len[REV11[s]!] = i; sym[REV11[s]!] = syms[start + j]!; }
    slot += total;
  }
  const n11 = prefix[11]! - CODE_PREFIX_ORG[11]!;
  if (n11) {
    if (slot + n11 > 2048) return null;
    for (let j = 0; j < n11; j++) { len[REV11[slot + j]!] = 11; sym[REV11[slot + j]!] = syms[CODE_PREFIX_ORG[11]! + j]!; }
    slot += n11;
  }
  return slot === 2048 ? { len, sym } : null;
}

/** Three interleaved Huffman streams: from src forwards, from end backwards, and from mid forwards. */
function decodeBytesCore(buf: Uint8Array, src: number, mid: number, end: number, out: Uint8Array, o: number, oEnd: number, lut: Lut): boolean {
  const midOrg = mid;
  let sBits = 0, sPos = 0, mBits = 0, mPos = 0, eBits = 0, ePos = 0;
  if (src > mid) return false;
  while (o < oEnd) {
    if (mid - src <= 1) { if (mid - src === 1) sBits |= buf[src]! << sPos; }
    else sBits |= (buf[src]! | (buf[src + 1]! << 8)) << sPos;
    let k = sBits & 0x7ff, n = lut.len[k]!;
    sPos -= n; sBits >>>= n;
    out[o++] = lut.sym[k]!;
    src += (7 - sPos) >> 3; sPos &= 7;
    if (o < oEnd) {
      if (end - mid <= 1) {
        if (end - mid === 1) { eBits |= buf[mid]! << ePos; mBits |= buf[mid]! << mPos; }
      } else {
        const v = buf[end - 2]! | (buf[end - 1]! << 8);
        eBits |= (((v >> 8) | (v << 8)) & 0xffff) << ePos;
        mBits |= (buf[mid]! | (buf[mid + 1]! << 8)) << mPos;
      }
      k = eBits & 0x7ff; n = lut.len[k]!;
      out[o++] = lut.sym[k]!;
      ePos -= n; eBits >>>= n;
      end -= (7 - ePos) >> 3; ePos &= 7;
      if (o < oEnd) {
        k = mBits & 0x7ff; n = lut.len[k]!;
        out[o++] = lut.sym[k]!;
        mPos -= n; mBits >>>= n;
        mid += (7 - mPos) >> 3; mPos &= 7;
      }
    }
    if (src > mid || mid > end) return false;
  }
  return src === midOrg && end === mid;
}

function decodeHuffman(buf: Uint8Array, src: number, srcSize: number, out: Uint8Array, o: number, outSize: number, type: number): number {
  const srcEnd = src + srcSize;
  const b = newReader(buf, src, srcEnd);
  const prefix = CODE_PREFIX_ORG.slice();
  const syms = new Uint8Array(1280);
  let numSyms: number;
  if (!readBitNoRefill(b)) numSyms = readCodeLengthsOld(b, syms, prefix);
  else if (!readBitNoRefill(b)) numSyms = readCodeLengthsNew(b, syms, prefix);
  else return -1;
  if (numSyms < 1) return -1;
  src = fwdPos(b);
  if (numSyms === 1) { out.fill(syms[0]!, o, o + outSize); return src - srcEnd; }
  const lut = makeLut(prefix, syms);
  if (!lut) return -1;
  if (type === 1) {
    if (src + 3 > srcEnd) return -1;
    const splitMid = buf[src]! | (buf[src + 1]! << 8);
    src += 2;
    if (!decodeBytesCore(buf, src, src + splitMid, srcEnd, out, o, o + outSize, lut)) return -1;
  } else {
    if (src + 6 > srcEnd) return -1;
    const half = (outSize + 1) >> 1;
    const splitMid = buf[src]! | (buf[src + 1]! << 8) | (buf[src + 2]! << 16);
    src += 3;
    if (splitMid > srcEnd - src) return -1;
    const mid = src + splitMid;
    const splitLeft = buf[src]! | (buf[src + 1]! << 8);
    src += 2;
    if (mid - src < splitLeft + 2 || srcEnd - mid < 3) return -1;
    const splitRight = buf[mid]! | (buf[mid + 1]! << 8);
    if (srcEnd - (mid + 2) < splitRight + 2) return -1;
    if (!decodeBytesCore(buf, src, src + splitLeft, mid, out, o, o + half, lut)) return -1;
    if (!decodeBytesCore(buf, mid + 2, mid + 2 + splitRight, srcEnd, out, o + half, o + outSize, lut)) return -1;
  }
  return srcSize;
}

// ---------------------------------------------------------------- tANS

interface TansData { A: number[]; B: number[] }

function tansDecodeTable(b: BitReader, Lbits: number): TansData | null {
  refill(b);
  const A: number[] = [], B: number[] = [];
  if (readBitNoRefill(b)) {
    const Q = readBitsNoRefill(b, 3), numSymbols = readBitsNoRefill(b, 8) + 1;
    if (numSymbols < 2) return null;
    let fluff = readFluff(b, numSymbols);
    const total = fluff + numSymbols;
    const rice = new Uint8Array(512 + 16);
    const br = toRice(b);
    if (!decodeRiceLengths(rice, total, br)) return null;
    fromRice(b, br);
    const ranges: HuffRange[] = [];
    fluff = convertToRanges(ranges, numSymbols, fluff, rice, numSymbols, b);
    if (fluff < 0) return null;
    refill(b);
    const L = 1 << Lbits;
    let cur = 0, average = 6, sum = 0;
    for (let ri = 0; ri < fluff; ri++) {
      let symbol = ranges[ri]!.symbol, num = ranges[ri]!.num;
      do {
        refill(b);
        const nextra = Q + rice[cur++]!;
        if (nextra > 15) return null;
        let v = readBitsNoRefillZero(b, nextra) + (1 << nextra) - (1 << Q);
        const avg4 = average >> 2;
        let limit = 2 * avg4;
        if (v <= limit) v = avg4 + (-(v & 1) ^ (v >>> 1));
        if (limit > v) limit = v;
        v += 1;
        average += limit - avg4;
        if (v === 1) A.push(symbol); else B.push(symbol * 65536 + v);
        sum += v;
        symbol++;
      } while (--num);
    }
    return sum === L ? { A, B } : null;
  }
  const seen = new Uint8Array(256), L = 1 << Lbits;
  let count = readBitsNoRefill(b, 3) + 1;
  const bitsPerSym = bsr(Lbits) + 1, maxDelta = readBitsNoRefill(b, bitsPerSym);
  if (maxDelta === 0 || maxDelta > Lbits) return null;
  let weight = 0, totalWeights = 0;
  do {
    refill(b);
    const sym = readBitsNoRefill(b, 8);
    if (seen[sym]) return null;
    weight += readBitsNoRefill(b, maxDelta);
    if (weight === 0) return null;
    seen[sym] = 1;
    if (weight === 1) A.push(sym); else B.push(sym * 65536 + weight);
    totalWeights += weight;
  } while (--count);
  refill(b);
  const sym = readBitsNoRefill(b, 8);
  if (seen[sym]) return null;
  if (L - totalWeights < weight || L - totalWeights <= 1) return null;
  B.push(sym * 65536 + (L - totalWeights));
  A.sort((x, y) => x - y);
  B.sort((x, y) => x - y);
  return { A, B };
}

interface TansLut { x: Uint32Array; bits: Uint8Array; sym: Uint8Array; w: Uint16Array }

function tansInitLut(t: TansData, Lbits: number): TansLut {
  const L = 1 << Lbits;
  const lut: TansLut = { x: new Uint32Array(L), bits: new Uint8Array(L), sym: new Uint8Array(L), w: new Uint16Array(L) };
  const aUsed = t.A.length, left = L - aUsed, sa = left >> 2;
  const ptr = [0, 0, 0, 0];
  let sb = sa + ((left & 3) > 0 ? 1 : 0);
  ptr[1] = sb;
  sb += sa + ((left & 3) > 1 ? 1 : 0);
  ptr[2] = sb;
  sb += sa + ((left & 3) > 2 ? 1 : 0);
  ptr[3] = sb;
  for (let i = 0; i < aUsed; i++) { const k = left + i; lut.w[k] = 0; lut.bits[k] = Lbits; lut.x[k] = L - 1; lut.sym[k] = t.A[i]!; }
  const put = (k: number, x: number, bits: number, sym: number, w: number) => { lut.x[k] = x; lut.bits[k] = bits; lut.sym[k] = sym; lut.w[k] = w; };
  let weightsSum = 0;
  for (const e of t.B) {
    const weight = e & 0xffff, symbol = Math.floor(e / 65536);
    if (weight > 4) {
      const symBits = bsr(weight);
      let Z = Lbits - symBits, x = (1 << Z) - 1, w = (L - 1) & (weight << Z), add = 1 << Z, bits = Z;
      let X = (1 << (symBits + 1)) - weight;
      for (let j = 0; j < 4; j++) {
        let d = ptr[j]!;
        const Y = (weight + ((weightsSum - j - 1) & 3)) >> 2;
        if (X >= Y) {
          for (let n = Y; n; n--) { put(d++, x, bits, symbol, w); w += add; }
          X -= Y;
        } else {
          for (let n = X; n; n--) { put(d++, x, bits, symbol, w); w += add; }
          Z--; add >>= 1; bits = Z; w = 0; x >>>= 1;
          for (let n = Y - X; n; n--) { put(d++, x, bits, symbol, w); w += add; }
          X = weight;
        }
        ptr[j] = d;
      }
    } else {
      let bitsMask = ((1 << weight) - 1) << (weightsSum & 3);
      bitsMask |= bitsMask >> 4;
      let n = weight, ww = weight;
      do {
        const idx = 31 - Math.clz32(bitsMask & -bitsMask);
        bitsMask &= bitsMask - 1;
        const d = ptr[idx]!++;
        const wb = bsr(ww);
        put(d, (1 << (Lbits - wb)) - 1, Lbits - wb, symbol, (L - 1) & (ww++ << (Lbits - wb)));
      } while (--n);
    }
    weightsSum += weight;
  }
  return lut;
}

const rd32 = (b: Uint8Array, p: number) => (b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16) | (b[p + 3]! << 24)) >>> 0;
const rd32be = (b: Uint8Array, p: number) => ((b[p]! << 24) | (b[p + 1]! << 16) | (b[p + 2]! << 8) | b[p + 3]!) >>> 0;

function decodeTans(buf: Uint8Array, src: number, srcSize: number, out: Uint8Array, o: number, outSize: number): number {
  if (srcSize < 8 || outSize < 5) return -1;
  let srcEnd = src + srcSize;
  const b = newReader(buf, src, srcEnd);
  if (readBitNoRefill(b)) return -1;
  const Lbits = readBitsNoRefill(b, 2) + 8;
  const t = tansDecodeTable(b, Lbits);
  if (!t) return -1;
  src = b.p - ((24 - b.bitpos) >> 3);
  if (src >= srcEnd) return -1;
  const lut = tansInitLut(t, Lbits);
  const mask = (1 << Lbits) - 1;
  let bitsF = rd32(buf, src);
  src += 4;
  let bitsB = rd32be(buf, srcEnd - 4);
  srcEnd -= 4;
  let posF = 32, posB = 32;
  const st = [0, 0, 0, 0, 0];
  st[0] = bitsF & mask; st[1] = bitsB & mask;
  bitsF >>>= Lbits; posF -= Lbits; bitsB >>>= Lbits; posB -= Lbits;
  st[2] = bitsF & mask; st[3] = bitsB & mask;
  bitsF >>>= Lbits; posF -= Lbits; bitsB >>>= Lbits; posB -= Lbits;
  bitsF = (bitsF | (rd32(buf, src) << posF)) >>> 0;
  src += (31 - posF) >> 3;
  posF |= 24;
  st[4] = bitsF & mask;
  bitsF >>>= Lbits; posF -= Lbits;
  let pF = src - (posF >> 3);
  posF &= 7;
  let pB = srcEnd + (posB >> 3);
  posB &= 7;
  let d = o;
  const dEnd = o + outSize - 5;
  if (pF > pB) return -1;
  // The rounds: 5 states, forwards (0,1 | 2,3 | 4) then backwards (0,1 | 2,3 | 4), refilling before each group.
  const order = [0, 1, -1, 2, 3, -1, 4];
  outer: while (d < dEnd) {
    for (const dir of [0, 1]) {
      for (const s of [-1, ...order]) {
        if (s < 0) {
          if (dir === 0) { bitsF = (bitsF | (rd32(buf, pF) << posF)) >>> 0; pF += (31 - posF) >> 3; posF |= 24; }
          else { bitsB = (bitsB | (rd32be(buf, pB - 4) << posB)) >>> 0; pB -= (31 - posB) >> 3; posB |= 24; }
          continue;
        }
        const e = st[s]!;
        out[d++] = lut.sym[e]!;
        const nb = lut.bits[e]!;
        if (dir === 0) { posF -= nb; st[s] = (bitsF & lut.x[e]!) + lut.w[e]!; bitsF = nb === 32 ? 0 : bitsF >>> nb; }
        else { posB -= nb; st[s] = (bitsB & lut.x[e]!) + lut.w[e]!; bitsB = nb === 32 ? 0 : bitsB >>> nb; }
        if (d >= dEnd) break outer;
      }
    }
  }
  if (pB - pF + (posF >> 3) + (posB >> 3) !== 0) return -1;
  if ((st[0]! | st[1]! | st[2]! | st[3]! | st[4]!) & ~0xff) return -1;
  for (let i = 0; i < 5; i++) out[dEnd + i] = st[i]!;
  return srcSize;
}

// ---------------------------------------------------------------- byte streams

/** A decoded entropy stream: the bytes and how much of the source it used. */
interface Decoded { data: Uint8Array; used: number }

function blockSize(buf: Uint8Array, src: number, srcEnd: number, capacity: number): number {
  if (srcEnd - src < 2) return -1;
  const type = (buf[src]! >> 4) & 7;
  if (type === 0) {
    let size: number;
    if (buf[src]! >= 0x80) { size = ((buf[src]! << 8) | buf[src + 1]!) & 0xfff; src += 2; }
    else {
      if (srcEnd - src < 3) return -1;
      size = (buf[src]! << 16) | (buf[src + 1]! << 8) | buf[src + 2]!;
      if (size & ~0x3ffff) return -1;
      src += 3;
    }
    if (size > capacity || srcEnd - src < size) return -1;
    return size;
  }
  if (type >= 6) return -1;
  let dstSize: number, srcSize: number;
  if (buf[src]! >= 0x80) {
    if (srcEnd - src < 3) return -1;
    const bits = (buf[src]! << 16) | (buf[src + 1]! << 8) | buf[src + 2]!;
    srcSize = bits & 0x3ff; dstSize = srcSize + ((bits >> 10) & 0x3ff) + 1; src += 3;
  } else {
    if (srcEnd - src < 5) return -1;
    const bits = rd32be(buf, src + 1);
    srcSize = bits & 0x3ffff; dstSize = (((bits >>> 18) | (buf[src]! << 14)) & 0x3ffff) + 1;
    if (srcSize >= dstSize) return -1;
    src += 5;
  }
  if (srcEnd - src < srcSize || dstSize > capacity) return -1;
  return dstSize;
}

/** One entropy-coded byte stream (types: 0 raw, 1 tANS, 2/4 Huffman, 3 RLE, 5 recursive). */
function decodeBytes(buf: Uint8Array, src: number, srcEnd: number, capacity: number): Decoded | null {
  const org = src;
  if (srcEnd - src < 2) return null;
  const type = (buf[src]! >> 4) & 7;
  if (type === 0) {
    let size: number;
    if (buf[src]! >= 0x80) { size = ((buf[src]! << 8) | buf[src + 1]!) & 0xfff; src += 2; }
    else {
      if (srcEnd - src < 3) return null;
      size = (buf[src]! << 16) | (buf[src + 1]! << 8) | buf[src + 2]!;
      if (size & ~0x3ffff) return null;
      src += 3;
    }
    if (size > capacity || srcEnd - src < size) return null;
    return { data: buf.subarray(src, src + size), used: src + size - org };
  }
  let srcSize: number, dstSize: number;
  if (buf[src]! >= 0x80) {
    if (srcEnd - src < 3) return null;
    const bits = (buf[src]! << 16) | (buf[src + 1]! << 8) | buf[src + 2]!;
    srcSize = bits & 0x3ff; dstSize = srcSize + ((bits >> 10) & 0x3ff) + 1; src += 3;
  } else {
    if (srcEnd - src < 5) return null;
    const bits = rd32be(buf, src + 1);
    srcSize = bits & 0x3ffff; dstSize = (((bits >>> 18) | (buf[src]! << 14)) & 0x3ffff) + 1;
    if (srcSize >= dstSize) return null;
    src += 5;
  }
  if (srcEnd - src < srcSize || dstSize > capacity) return null;
  const out = new Uint8Array(dstSize + 16);
  let used = -1;
  switch (type) {
    case 2: case 4: used = decodeHuffman(buf, src, srcSize, out, 0, dstSize, type >> 1); break;
    case 5: used = decodeRecursive(buf, src, srcSize, out, dstSize); break;
    case 3: used = decodeRle(buf, src, srcSize, out, dstSize); break;
    case 1: used = decodeTans(buf, src, srcSize, out, 0, dstSize); break;
  }
  if (used !== srcSize) return null;
  return { data: out.subarray(0, dstSize), used: src + srcSize - org };
}

function decodeRecursive(buf: Uint8Array, src: number, srcSize: number, out: Uint8Array, outSize: number): number {
  const org = src, srcEnd = src + srcSize;
  if (srcSize < 6) return -1;
  let n = buf[src]! & 0x7f;
  if (n < 2) return -1;
  if (!(buf[src]! & 0x80)) {
    src++;
    let o = 0;
    do {
      const d = decodeBytes(buf, src, srcEnd, outSize - o);
      if (!d) return -1;
      out.set(d.data, o);
      o += d.data.length;
      src += d.used;
    } while (--n);
    if (o !== outSize) return -1;
    return src - org;
  }
  const r = decodeMultiArray(buf, src, srcEnd, outSize, 1);
  if (!r) return -1;
  if (r.arrays[0]!.length !== outSize) return -1;
  out.set(r.arrays[0]!, 0);
  return r.used;
}

function decodeMultiArray(buf: Uint8Array, src: number, srcEnd: number, capacity: number, arrayCount: number): { arrays: Uint8Array[]; used: number } | null {
  const org = src;
  if (srcEnd - src < 4) return null;
  let numArrays = buf[src++]!;
  if (!(numArrays & 0x80)) return null;
  numArrays &= 0x3f;
  if (numArrays === 0) {
    const arrays: Uint8Array[] = [];
    let total = 0;
    for (let i = 0; i < arrayCount; i++) {
      const d = decodeBytes(buf, src, srcEnd, capacity - total);
      if (!d) return null;
      arrays.push(d.data); total += d.data.length; src += d.used;
    }
    return { arrays, used: src - org };
  }
  const ent: Uint8Array[] = [], entPos: number[] = [];
  let total = 0;
  for (let i = 0; i < numArrays; i++) {
    const d = decodeBytes(buf, src, srcEnd, 0x7fffffff);
    if (!d) return null;
    ent.push(d.data); entPos.push(0); total += d.data.length; src += d.used;
  }
  if (srcEnd - src < 3) return null;
  const Q = buf[src]! | (buf[src + 1]! << 8);
  src += 2;
  const numIndexes = blockSize(buf, src, srcEnd, total);
  if (numIndexes < 0) return null;
  let numLens = numIndexes - arrayCount;
  if (numLens < 1) return null;
  let lenlog2: Uint8Array, idx: Uint8Array;
  if (Q & 0x8000) {
    const d = decodeBytes(buf, src, srcEnd, numIndexes);
    if (!d || d.data.length !== numIndexes) return null;
    src += d.used;
    lenlog2 = new Uint8Array(numIndexes); idx = new Uint8Array(numIndexes);
    for (let i = 0; i < numIndexes; i++) { const t = d.data[i]!; lenlog2[i] = t >> 4; idx[i] = t & 0xf; }
    numLens = numIndexes;
  } else {
    const chunk = numIndexes - arrayCount;
    const d1 = decodeBytes(buf, src, srcEnd, numIndexes);
    if (!d1 || d1.data.length !== numIndexes) return null;
    src += d1.used;
    const d2 = decodeBytes(buf, src, srcEnd, chunk);
    if (!d2 || d2.data.length !== chunk) return null;
    src += d2.used;
    idx = d1.data; lenlog2 = d2.data;
    for (let i = 0; i < chunk; i++) if (lenlog2[i]! > 16) return null;
  }
  const varbits = Q & 0x3fff;
  if (srcEnd - src < varbits) return null;
  const actualEnd = src + varbits;
  const intervals = new Uint32Array(numLens);
  // forward and backward bit streams over [src, actualEnd), values of lenlog2[i] bits each (with an implicit leading 1)
  let f = src, bitsF = 0, posF = 24, bk = actualEnd, bitsB = 0, posB = 24;
  const at = (p: number) => (p >= 0 && p < buf.length ? buf[p]! : 0);
  let i = 0;
  const stepF = (nb: number) => {
    bitsF = (bitsF | (((at(f) << 24) | (at(f + 1) << 16) | (at(f + 2) << 8) | at(f + 3)) >>> (24 - posF))) >>> 0;
    f += (posF + 7) >> 3;
    bitsF = rotl(bitsF | 1, nb);
    posF += nb - 8 * ((posF + 7) >> 3);
    const mask = nb >= 31 ? 0xffffffff : (2 ** (nb + 1)) - 1; // the value keeps its leading 1
    const v = (bitsF & mask) >>> 0;
    bitsF = (bitsF & ~mask) >>> 0;
    return v;
  };
  const stepB = (nb: number) => {
    bitsB = (bitsB | ((at(bk - 4) | (at(bk - 3) << 8) | (at(bk - 2) << 16) | (at(bk - 1) << 24)) >>> (24 - posB))) >>> 0;
    bk -= (posB + 7) >> 3;
    bitsB = rotl(bitsB | 1, nb);
    posB += nb - 8 * ((posB + 7) >> 3);
    const mask = nb >= 31 ? 0xffffffff : (2 ** (nb + 1)) - 1;
    const v = (bitsB & mask) >>> 0;
    bitsB = (bitsB & ~mask) >>> 0;
    return v;
  };
  for (; i + 2 <= numLens; i += 2) { intervals[i] = stepF(lenlog2[i]!); intervals[i + 1] = stepB(lenlog2[i + 1]!); }
  if (i < numLens) intervals[i] = stepF(lenlog2[i]!);
  if (idx[numIndexes - 1]) return null;
  let indi = 0, leni = 0;
  const inc = Q & 0x8000 ? 1 : 0;
  const arrays: Uint8Array[] = [];
  let produced = 0;
  for (let a = 0; a < arrayCount; a++) {
    const parts: Uint8Array[] = [];
    let source: number;
    if (indi >= numIndexes) return null;
    while ((source = idx[indi++]!) !== 0) {
      if (source > numArrays || leni >= numLens) return null;
      const len = intervals[leni++]!;
      const left = ent[source - 1]!.length - entPos[source - 1]!;
      if (len > left || len > capacity - produced) return null;
      parts.push(ent[source - 1]!.subarray(entPos[source - 1]!, entPos[source - 1]! + len));
      entPos[source - 1]! += len;
      produced += len;
    }
    leni += inc;
    const size = parts.reduce((s, p) => s + p.length, 0), arr = new Uint8Array(size);
    let o = 0;
    for (const p of parts) { arr.set(p, o); o += p.length; }
    arrays.push(arr);
  }
  if (indi !== numIndexes || leni !== numLens) return null;
  for (let k = 0; k < numArrays; k++) if (entPos[k] !== ent[k]!.length) return null;
  return { arrays, used: actualEnd - org };
}

function decodeRle(buf: Uint8Array, src: number, srcSize: number, dst: Uint8Array, dstSize: number): number {
  if (srcSize <= 1) {
    if (srcSize !== 1) return -1;
    dst.fill(buf[src]!, 0, dstSize);
    return 1;
  }
  let cmd = buf, cp = src + 1, ce = src + srcSize;
  if (buf[src]) {
    const d = decodeBytes(buf, src, src + srcSize, 0x7fffffff);
    if (!d || d.used <= 0) return -1;
    const rest = buf.subarray(src + d.used, src + srcSize);
    cmd = new Uint8Array(d.data.length + rest.length);
    cmd.set(d.data); cmd.set(rest, d.data.length);
    cp = 0; ce = cmd.length;
  }
  let o = 0, rleByte = 0;
  while (cp < ce) {
    const c = cmd[ce - 1]!;
    if (((c - 1) >>> 0) >= 0x2f) {
      ce--;
      const copy = (-1 - c) & 0xf, rle = c >> 4;
      if (dstSize - o < copy + rle || ce - cp < copy) return -1;
      dst.set(cmd.subarray(cp, cp + copy), o); cp += copy; o += copy;
      dst.fill(rleByte, o, o + rle); o += rle;
    } else if (c >= 0x10) {
      const data = (cmd[ce - 2]! | (cmd[ce - 1]! << 8)) - 4096;
      ce -= 2;
      const copy = data & 0x3f, rle = data >> 6;
      if (dstSize - o < copy + rle || ce - cp < copy) return -1;
      dst.set(cmd.subarray(cp, cp + copy), o); cp += copy; o += copy;
      dst.fill(rleByte, o, o + rle); o += rle;
    } else if (c === 1) {
      rleByte = cmd[cp++]!;
      ce--;
    } else if (c >= 9) {
      const rle = ((cmd[ce - 2]! | (cmd[ce - 1]! << 8)) - 0x8ff) * 128;
      ce -= 2;
      if (dstSize - o < rle) return -1;
      dst.fill(rleByte, o, o + rle); o += rle;
    } else {
      const copy = ((cmd[ce - 2]! | (cmd[ce - 1]! << 8)) - 511) * 64;
      ce -= 2;
      if (ce - cp < copy || dstSize - o < copy) return -1;
      dst.set(cmd.subarray(cp, cp + copy), o); cp += copy; o += copy;
    }
  }
  if (ce !== cp || o !== dstSize) return -1;
  return srcSize;
}

// ---------------------------------------------------------------- LZ

interface LzTable { lit: Uint8Array; cmd: Uint8Array; offs: Int32Array; lens: Int32Array }

function unpackOffsets(buf: Uint8Array, src: number, srcEnd: number, packedOffs: Uint8Array, packedExtra: Uint8Array | null, scale: number, packedLens: Uint8Array): { offs: Int32Array; lens: Int32Array } | null {
  const a = newReader(buf, src, srcEnd);
  const b = newReaderB(buf, srcEnd, src);
  if (b.bits < 0x2000) return null;
  let n = 31 - bsr(b.bits);
  b.bitpos += n; b.bits = (b.bits << n) >>> 0;
  refillB(b);
  n++;
  const u32LenCount = (b.bits >>> (32 - n)) - 1;
  b.bitpos += n; b.bits = (b.bits << n) >>> 0;
  refillB(b);
  const offs = new Int32Array(packedOffs.length);
  let k = 0;
  if (scale === 0) {
    for (let i = 0; i < packedOffs.length;) {
      offs[k++] = -readDistance(a, packedOffs[i++]!, false);
      if (i === packedOffs.length) break;
      offs[k++] = -readDistance(b, packedOffs[i++]!, true);
    }
  } else {
    for (let i = 0; i < packedOffs.length;) {
      let cmd = packedOffs[i++]!;
      if ((cmd >> 3) > 26) return null;
      let o = (((8 + (cmd & 7)) * 2 ** (cmd >> 3)) + readMoreThan24(a, cmd >> 3, false));
      offs[k++] = 8 - o;
      if (i === packedOffs.length) break;
      cmd = packedOffs[i++]!;
      if ((cmd >> 3) > 26) return null;
      o = (((8 + (cmd & 7)) * 2 ** (cmd >> 3)) + readMoreThan24(b, cmd >> 3, true));
      offs[k++] = 8 - o;
    }
    if (scale !== 1) for (let i = 0; i < offs.length; i++) offs[i] = scale * offs[i]! - packedExtra![i]!;
  }
  if (u32LenCount > 512) return null;
  const u32 = new Int32Array(u32LenCount);
  let i = 0;
  for (; i + 1 < u32LenCount; i += 2) {
    const x = readLength(a, false); if (x < 0) return null; u32[i] = x;
    const y = readLength(b, true); if (y < 0) return null; u32[i + 1] = y;
  }
  if (i < u32LenCount) { const x = readLength(a, false); if (x < 0) return null; u32[i] = x; }
  const pa = a.p - ((24 - a.bitpos) >> 3), pb = b.p + ((24 - b.bitpos) >> 3);
  if (pa !== pb) return null;
  const lens = new Int32Array(packedLens.length);
  let u = 0;
  for (let j = 0; j < packedLens.length; j++) {
    let v = packedLens[j]!;
    if (v === 255) { if (u >= u32LenCount) return null; v = u32[u++]! + 255; }
    lens[j] = v + 3;
  }
  if (u !== u32LenCount) return null;
  return { offs, lens };
}

function readLzTable(mode: number, buf: Uint8Array, src: number, srcEnd: number, dst: Uint8Array, d: number, dstSize: number, offset: number): LzTable | null {
  if (mode > 1 || srcEnd - src < 13) return null;
  if (offset === 0) { dst.set(buf.subarray(src, src + 8), d); src += 8; }
  if (buf[src]! & 0x80) return null; // excess bytes: not supported
  const lit = decodeBytes(buf, src, srcEnd, dstSize);
  if (!lit) return null;
  src += lit.used;
  const cmd = decodeBytes(buf, src, srcEnd, dstSize);
  if (!cmd) return null;
  src += cmd.used;
  if (srcEnd - src < 3) return null;
  let scale = 0, packedOffs: Decoded | null, extra: Decoded | null = null;
  if (buf[src]! & 0x80) {
    scale = buf[src]! - 127;
    src++;
    packedOffs = decodeBytes(buf, src, srcEnd, cmd.data.length);
    if (!packedOffs) return null;
    src += packedOffs.used;
    if (scale !== 1) {
      extra = decodeBytes(buf, src, srcEnd, packedOffs.data.length);
      if (!extra || extra.data.length !== packedOffs.data.length) return null;
      src += extra.used;
    }
  } else {
    packedOffs = decodeBytes(buf, src, srcEnd, cmd.data.length);
    if (!packedOffs) return null;
    src += packedOffs.used;
  }
  const packedLens = decodeBytes(buf, src, srcEnd, dstSize >> 2);
  if (!packedLens) return null;
  src += packedLens.used;
  const u = unpackOffsets(buf, src, srcEnd, packedOffs.data, extra?.data ?? null, scale, packedLens.data);
  if (!u) return null;
  return { lit: lit.data, cmd: cmd.data, offs: u.offs, lens: u.lens };
}

/** Copy `len` bytes from d + off to d, in 8-byte steps as the reference decoder does (equal to a byte loop for off ≤ -8). */
function copyMatch(dst: Uint8Array, d: number, off: number, len: number): void {
  let s = d + off;
  if (off <= -8) { for (let i = 0; i < len; i++) dst[d + i] = dst[s + i]!; return; }
  const t = new Uint8Array(8);
  for (let i = 0; i < len; i += 8) { t.set(dst.subarray(s + i, s + i + 8)); dst.set(t.subarray(0, Math.min(8, len - i)), d + i); }
}

function processLzRuns(mode: number, dst: Uint8Array, start: number, end: number, dstStart: number, t: LzTable): boolean {
  let d = start, lp = 0, li = 0, oi = 0;
  const { cmd, lit, offs, lens } = t;
  const recent = [0, 0, 0, -8, -8, -8, 0];
  let last = -8;
  for (let ci = 0; ci < cmd.length; ci++) {
    const f = cmd[ci]!;
    let litlen = f & 3;
    const oIdx = f >> 6;
    let matchlen = (f >> 2) & 0xf;
    if (litlen === 3) { if (li >= lens.length) return false; litlen = lens[li++]!; }
    recent[6] = oi < offs.length ? offs[oi]! : 0;
    if (lp + litlen > lit.length || d + litlen > end) return false;
    if (mode === 0) for (let i = 0; i < litlen; i++) dst[d + i] = (lit[lp + i]! + dst[d + i + last]!) & 255;
    else dst.set(lit.subarray(lp, lp + litlen), d);
    d += litlen; lp += litlen;
    const offset = recent[oIdx + 3]!;
    recent[oIdx + 3] = recent[oIdx + 2]!;
    recent[oIdx + 2] = recent[oIdx + 1]!;
    recent[oIdx + 1] = recent[oIdx]!;
    recent[3] = offset;
    last = offset;
    if (oIdx === 3) oi++;
    if (offset >= 0 || -offset > d - dstStart) return false;
    if (matchlen !== 15) matchlen += 2;
    else { if (li >= lens.length) return false; matchlen = 14 + lens[li++]!; }
    if (matchlen > end - d) return false;
    copyMatch(dst, d, offset, matchlen);
    d += matchlen;
  }
  if (oi !== offs.length || li !== lens.length) return false;
  const fin = end - d;
  if (fin !== lit.length - lp) return false;
  if (mode === 0) for (let i = 0; i < fin; i++) dst[d + i] = (lit[lp + i]! + dst[d + i + last]!) & 255;
  else dst.set(lit.subarray(lp, lp + fin), d);
  return true;
}

function decodeQuantum(dst: Uint8Array, d: number, dEnd: number, buf: Uint8Array, src: number, srcEnd: number): number {
  const srcIn = src;
  while (dEnd - d !== 0) {
    let count = dEnd - d;
    if (count > 0x20000) count = 0x20000;
    if (srcEnd - src < 4) return -1;
    const hdr = buf[src + 2]! | (buf[src + 1]! << 8) | (buf[src]! << 16);
    let used: number;
    if (!(hdr & 0x800000)) {
      const r = decodeBytes(buf, src, srcEnd, count);
      if (!r || r.data.length !== count) return -1;
      dst.set(r.data, d);
      used = r.used;
    } else {
      src += 3;
      used = hdr & 0x7ffff;
      const mode = (hdr >> 19) & 0xf;
      if (srcEnd - src < used) return -1;
      if (used < count) {
        const t = readLzTable(mode, buf, src, src + used, dst, d, count, d);
        if (!t) return -1;
        if (!processLzRuns(mode, dst, d + (d === 0 ? 8 : 0), d + count, 0, t)) return -1;
      } else if (used > count || mode !== 0) return -1;
      else dst.set(buf.subarray(src, src + count), d);
    }
    src += used;
    d += count;
  }
  return src - srcIn;
}

/**
 * Decompress an Oodle stream of known output size. Kraken only; throws OodleError on other codecs or bad data.
 * `dst` is the whole output: matches may reach back into earlier blocks of the same call.
 */
export function oodleDecompress(src: Uint8Array, dstLen: number): Uint8Array {
  const dst = new Uint8Array(dstLen + 64);
  let s = 0, offset = 0;
  let type = 0, uncompressed = false, checksums = false;
  while (offset < dstLen) {
    if ((offset & 0x3ffff) === 0) {
      const b0 = src[s]!;
      if ((b0 & 0xf) !== 0xc || ((b0 >> 4) & 3) !== 0) fail('неверный заголовок блока');
      uncompressed = ((b0 >> 6) & 1) === 1;
      type = src[s + 1]! & 0x7f;
      checksums = (src[s + 1]! >> 7) === 1;
      s += 2;
    }
    const left = Math.min(0x40000, dstLen - offset);
    if (uncompressed) {
      if (src.length - s < left) fail('данные обрываются');
      dst.set(src.subarray(s, s + left), offset);
      s += left; offset += left;
      continue;
    }
    if (type !== 6) fail(type === 10 || type === 11 ? 'Mermaid/Selkie пока не поддерживается' : type === 12 ? 'Leviathan пока не поддерживается' : `неизвестный кодек ${type}`);
    // quantum header
    const v = (src[s]! << 16) | (src[s + 1]! << 8) | src[s + 2]!;
    const size = v & 0x3ffff;
    let compSize: number;
    if (size !== 0x3ffff) {
      compSize = size + 1;
      s += checksums ? 6 : 3;
    } else if ((v >> 18) === 1) {
      dst.fill(src[s + 3]!, offset, offset + left);
      s += 4; offset += left;
      continue;
    } else fail('неверный заголовок кванта');
    if (src.length - s < compSize!) fail('данные обрываются');
    if (compSize! > left) fail('неверный размер кванта');
    if (compSize! === left) dst.set(src.subarray(s, s + left), offset);
    else {
      const n = decodeQuantum(dst, offset, offset + left, src, s, s + compSize!);
      if (n !== compSize!) fail('повреждённые данные Kraken');
    }
    s += compSize!;
    offset += left;
  }
  return dst.subarray(0, dstLen);
}
