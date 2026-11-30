// LZX (Xbox 360 XMemCompress flavour): one independent stream per call, 32 KB frames,
// 16-bit little-endian words read MSB first. Own dependency-free implementation.

const MIN_MATCH = 2;
const NUM_CHARS = 256;
const LENGTH_SYMS = 249;
const PRETREE_SYMS = 20;
const FRAME = 32768;

const EXTRA = new Uint8Array(51);
const BASE = new Uint32Array(51);
{
  for (let i = 0, j = 0; i < 51; i += 2) {
    EXTRA[i] = j;
    if (i + 1 < 51) EXTRA[i + 1] = j;
    if (i !== 0 && j < 17) j++;
  }
  for (let i = 0, j = 0; i < 51; i++) { BASE[i] = j; j += 1 << EXTRA[i]!; }
}

/** Position slot count by window size (log2). */
function slots(windowBits: number): number {
  if (windowBits === 21) return 50;
  if (windowBits === 20) return 42;
  return windowBits * 2;
}

class Bits {
  buf = 0;
  left = 0;
  constructor(readonly src: Uint8Array, public p: number, readonly end: number) {}
  private word(): void {
    const s = this.src, p = this.p;
    const w = p + 1 < this.end ? s[p]! | (s[p + 1]! << 8) : 0;
    this.p = p + 2;
    this.buf = ((this.buf << 16) | w) >>> 0;
    this.left += 16;
  }
  ensure(n: number): void { while (this.left < n) this.word(); }
  peek(n: number): number { return (this.buf >>> (this.left - n)) & ((1 << n) - 1); }
  drop(n: number): void { this.left -= n; this.buf &= this.left >= 32 ? 0xffffffff : (1 << this.left) - 1; }
  read(n: number): number {
    if (n === 0) return 0;
    if (n > 16) { const hi = this.read(n - 16); return hi * 65536 + this.read(16); }
    this.ensure(n);
    const v = this.peek(n);
    this.drop(n);
    return v;
  }
}

/** Canonical Huffman table: full 16-bit lookup of (symbol << 5 | length), 0 if unused. */
class Huff {
  readonly lens: Uint8Array;
  table = new Uint32Array(0);
  empty = true;
  constructor(n: number) { this.lens = new Uint8Array(n); }
  build(): void {
    const lens = this.lens;
    let max = 0;
    for (const l of lens) if (l > max) max = l;
    this.empty = max === 0;
    if (this.empty) return;
    const bits = max;
    const t = new Uint32Array(1 << bits);
    let code = 0;
    for (let len = 1; len <= bits; len++) {
      for (let s = 0; s < lens.length; s++) {
        if (lens[s] !== len) continue;
        const span = 1 << (bits - len);
        const start = code << (bits - len);
        if (start + span > t.length) throw new Error('LZX: переполнение дерева Хаффмана');
        t.fill((s << 5) | len, start, start + span);
        code++;
      }
      code <<= 1;
    }
    this.table = t;
    this.maxBits = bits;
  }
  maxBits = 0;
  sym(b: Bits): number {
    if (this.empty) throw new Error('LZX: пустое дерево');
    b.ensure(this.maxBits);
    const e = this.table[b.peek(this.maxBits)]!;
    if (!e) throw new Error('LZX: неверный код');
    b.drop(e & 31);
    return e >>> 5;
  }
}

function readLengths(b: Bits, lens: Uint8Array, first: number, last: number): void {
  const pre = new Huff(PRETREE_SYMS);
  for (let i = 0; i < PRETREE_SYMS; i++) pre.lens[i] = b.read(4);
  pre.build();
  for (let x = first; x < last;) {
    let z = pre.sym(b);
    if (z === 17) {
      let n = b.read(4) + 4;
      while (n-- && x < last) lens[x++] = 0;
    } else if (z === 18) {
      let n = b.read(5) + 20;
      while (n-- && x < last) lens[x++] = 0;
    } else if (z === 19) {
      let n = b.read(1) + 4;
      z = pre.sym(b);
      z = lens[x]! - z;
      if (z < 0) z += 17;
      while (n-- && x < last) lens[x++] = z;
    } else {
      z = lens[x]! - z;
      if (z < 0) z += 17;
      lens[x++] = z;
    }
  }
}

/**
 * Decompress one LZX stream (as written by XMemCompress, window 2^windowBits)
 * from src[sp..ep) into a new buffer of outSize bytes.
 */
export function lzxDecompress(src: Uint8Array, sp: number, ep: number, outSize: number, windowBits = 17, want = outSize): Uint8Array {
  const out = new Uint8Array(outSize);
  const b = new Bits(src, sp, ep);
  const nslots = slots(windowBits);
  const main = new Huff(NUM_CHARS + nslots * 8);
  const length = new Huff(LENGTH_SYMS);
  const aligned = new Huff(8);
  let r0 = 1, r1 = 1, r2 = 1;
  let blockType = 0, blockLen = 0, remaining = 0;
  let intelStarted = false;
  let intelSize = 0;
  {
    const hasIntel = b.read(1);
    if (hasIntel) { const hi = b.read(16); intelSize = hi * 65536 + b.read(16); }
  }
  let pos = 0;
  while (pos < outSize) {
    const frameEnd = Math.min(pos + FRAME, outSize);
    const frameStart = pos;
    while (pos < frameEnd) {
      if (remaining === 0) {
        // XMem streams do not pad odd uncompressed blocks
        blockType = b.read(3);
        const hi = b.read(16);
        blockLen = remaining = (hi << 8) | b.read(8);
        if (blockType === 2) {
          for (let i = 0; i < 8; i++) aligned.lens[i] = b.read(3);
          aligned.build();
        }
        if (blockType === 1 || blockType === 2) {
          readLengths(b, main.lens, 0, NUM_CHARS);
          readLengths(b, main.lens, NUM_CHARS, NUM_CHARS + nslots * 8);
          main.build();
          if (main.lens[0xe8]) intelStarted = true;
          readLengths(b, length.lens, 0, LENGTH_SYMS);
          length.build();
        } else if (blockType === 3) {
          intelStarted = true;
          b.ensure(16);
          if (b.left > 16) b.p -= 2;
          b.left = 0; b.buf = 0;
          const s = src, p = b.p;
          const le = (o: number): number => (s[o]! | (s[o + 1]! << 8) | (s[o + 2]! << 16) | (s[o + 3]! << 24)) >>> 0;
          r0 = le(p); r1 = le(p + 4); r2 = le(p + 8);
          b.p += 12;
        } else throw new Error(`LZX: неверный тип блока ${blockType}`);
        if (blockLen === 0) throw new Error('LZX: пустой блок');
      }
      let run = Math.min(remaining, frameEnd - pos);
      remaining -= run;
      if (blockType === 3) {
        if (b.p + run > ep) throw new Error('LZX: обрыв данных');
        out.set(src.subarray(b.p, b.p + run), pos);
        b.p += run; pos += run;
        continue;
      }
      while (run > 0) {
        // only the first `want` bytes are needed (a clip's head): stop as soon as they are out
        if (pos >= want) return out.subarray(0, want);
        let me = main.sym(b);
        if (me < NUM_CHARS) { out[pos++] = me; run--; continue; }
        me -= NUM_CHARS;
        let len = me & 7;
        if (len === 7) len += length.sym(b);
        len += MIN_MATCH;
        let off = me >>> 3;
        if (off > 2) {
          const extra = EXTRA[off]!;
          if (blockType === 2) {
            off = BASE[off]! - 2;
            if (extra > 3) off += b.read(extra - 3) * 8 + aligned.sym(b);
            else if (extra === 3) off += aligned.sym(b);
            else if (extra > 0) off += b.read(extra);
            else off = 1;
          } else {
            off = off !== 3 ? BASE[off]! - 2 + b.read(extra) : 1;
          }
          r2 = r1; r1 = r0; r0 = off;
        } else if (off === 0) off = r0;
        else if (off === 1) { off = r1; r1 = r0; r0 = off; }
        else { off = r2; r2 = r0; r0 = off; }
        if (off > pos) throw new Error('LZX: смещение вне потока');
        if (pos + len > outSize) throw new Error('LZX: совпадение за концом');
        for (let i = 0; i < len; i++, pos++) out[pos] = out[pos - off]!;
        run -= len;
      }
      if (run < 0) {
        if (-run > remaining) throw new Error('LZX: выход за блок');
        remaining += run;
      }
    }
    // realign the bitstream at frame boundaries
    if (b.left > 0) b.ensure(16);
    if (b.left & 15) b.drop(b.left & 15);
    if (intelStarted && intelSize && frameEnd - frameStart > 10) e8(out, frameStart, frameEnd, intelSize);
  }
  return out;
}

function e8(d: Uint8Array, start: number, end: number, size: number): void {
  const stop = end - 10;
  let cur = start;
  for (let i = start; i < stop;) {
    if (d[i++] !== 0xe8) { cur++; continue; }
    const abs = d[i]! | (d[i + 1]! << 8) | (d[i + 2]! << 16) | (d[i + 3]! << 24);
    if (abs >= -cur && abs < size) {
      const rel = abs >= 0 ? abs - cur : abs + size;
      d[i] = rel & 255; d[i + 1] = (rel >> 8) & 255; d[i + 2] = (rel >> 16) & 255; d[i + 3] = (rel >>> 24) & 255;
    }
    i += 4; cur += 5;
  }
}

/**
 * XMemCompress output: LZX frames each prefixed by a big-endian u16 compressed size
 * (or 0xFF, u16 uncompressed, u16 compressed). The frames form one continuous stream.
 */
export function xmemDecompress(src: Uint8Array, sp: number, ep: number, outSize: number, windowBits = 17, want = outSize): Uint8Array {
  const parts: Uint8Array[] = [];
  let total = 0, produced = 0;
  for (let p = sp; p + 2 <= ep && produced < outSize;) {
    let us = FRAME, cs: number;
    if (src[p] === 0xff) { us = (src[p + 1]! << 8) | src[p + 2]!; cs = (src[p + 3]! << 8) | src[p + 4]!; p += 5; }
    else { cs = (src[p]! << 8) | src[p + 1]!; p += 2; }
    if (cs === 0 || p + cs > ep) break;
    parts.push(src.subarray(p, p + cs));
    total += cs; produced += us; p += cs;
  }
  const joined = new Uint8Array(total);
  let o = 0;
  for (const q of parts) { joined.set(q, o); o += q.length; }
  return lzxDecompress(joined, 0, total, outSize, windowBits, want);
}
