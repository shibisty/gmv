// LZMA and LZMA2 decoders that work in steps over a sliding window (the dictionary), so that large solid 7z blocks are
// decoded without holding the whole output. Written after the public-domain reference decoder (LzmaSpec.cpp) and the
// LZMA2 chunk description of xz / 7-Zip.
//
// The decoder never reads past `inEnd`: before every symbol it needs at most MAX_SYMBOL_BYTES of input, so callers either
// give the whole remaining input (`final`) or keep at least that much buffered.

export const LZMA_MAX_SYMBOL_BYTES = 32;

const probs = (n: number): Uint16Array => new Uint16Array(n).fill(1024);

class Len {
  choice = probs(2); low = probs(16 << 3); mid = probs(16 << 3); high = probs(256);
  reset(): void { for (const a of [this.choice, this.low, this.mid, this.high]) a.fill(1024); }
}

/** Raw LZMA decoder (no header) writing into a ring window; the caller drains the window with `take`. */
export class LzmaDecoder {
  // input
  inp: Uint8Array = new Uint8Array(0);
  ip = 0;
  inEnd = 0;
  // range coder
  private range = 0;
  private code = 0;
  // window
  readonly win: Uint8Array;
  private wpos = 0;
  /** Bytes written in total (position in the output stream). */
  total = 0;
  private filled = 0;
  // model
  private lc = 0; private lp = 0; private pb = 0;
  private literal: Uint16Array = probs(0x300);
  private isMatch = probs(12 << 4); private isRep = probs(12); private isRepG0 = probs(12); private isRepG1 = probs(12);
  private isRepG2 = probs(12); private isRep0Long = probs(12 << 4); private posSlot = probs(4 << 6); private posDec = probs(115);
  private align = probs(16); private len = new Len(); private repLen = new Len();
  private state = 0; private rep0 = 0; private rep1 = 0; private rep2 = 0; private rep3 = 0;
  /** A match that did not fit into the output limit: the rest is copied on the next call. */
  private pending = 0;
  /** End marker seen. */
  ended = false;

  constructor(dictSize: number) {
    this.win = new Uint8Array(Math.max(4096, dictSize));
  }

  setProps(propsByte: number): void {
    let d = propsByte;
    if (d >= 9 * 5 * 5) throw new Error('LZMA: неверные свойства');
    this.lc = d % 9; d = (d / 9) | 0; this.lp = d % 5; this.pb = (d / 5) | 0;
    if (this.literal.length !== 0x300 << (this.lc + this.lp)) this.literal = probs(0x300 << (this.lc + this.lp));
  }

  resetState(): void {
    this.literal.fill(1024);
    for (const a of [this.isMatch, this.isRep, this.isRepG0, this.isRepG1, this.isRepG2, this.isRep0Long, this.posSlot, this.posDec, this.align]) a.fill(1024);
    this.len.reset(); this.repLen.reset();
    this.state = 0; this.rep0 = this.rep1 = this.rep2 = this.rep3 = 0; this.pending = 0; this.ended = false;
  }

  /** Forget the dictionary (LZMA2 dictionary reset). */
  resetDict(): void { this.filled = 0; }

  /** Start the range coder at ip (5 bytes: 0 and the 32-bit code). */
  initRange(): void {
    this.range = 0xffffffff; this.code = 0;
    this.ip++; // always 0
    for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | this.inp[this.ip++]!) >>> 0;
  }

  /** Copy uncompressed bytes into the window (LZMA2 stored chunk). */
  putRaw(src: Uint8Array, start: number, n: number): void {
    for (let i = 0; i < n; i++) this.putByte(src[start + i]!);
  }

  private putByte(b: number): void {
    this.win[this.wpos++] = b;
    if (this.wpos === this.win.length) this.wpos = 0;
    if (this.filled < this.win.length) this.filled++;
    this.total++;
  }

  private getByte(dist: number): number {
    let p = this.wpos - dist - 1;
    if (p < 0) p += this.win.length;
    return this.win[p]!;
  }

  private normalize(): void {
    if (this.range < 0x1000000) { this.range = (this.range << 8) >>> 0; this.code = ((this.code << 8) | (this.inp[this.ip++] ?? 0)) >>> 0; }
  }

  private bit(p: Uint16Array, i: number): number {
    const v = p[i]!, bound = (this.range >>> 11) * v;
    let s: number;
    if (this.code < bound) { p[i] = v + ((2048 - v) >>> 5); this.range = bound; s = 0; }
    else { p[i] = v - (v >>> 5); this.code = (this.code - bound) >>> 0; this.range = (this.range - bound) >>> 0; s = 1; }
    this.normalize();
    return s;
  }

  private tree(p: Uint16Array, base: number, bits: number): number { let m = 1; for (let i = 0; i < bits; i++) m = (m << 1) + this.bit(p, base + m); return m - (1 << bits); }
  private reverse(p: Uint16Array, base: number, bits: number): number { let m = 1, s = 0; for (let i = 0; i < bits; i++) { const b = this.bit(p, base + m); m = (m << 1) + b; s |= b << i; } return s; }
  private direct(n: number): number {
    let r = 0;
    for (; n > 0; n--) {
      this.range >>>= 1;
      let t = 0;
      if (this.code >= this.range) { this.code = (this.code - this.range) >>> 0; t = 1; }
      r = ((r << 1) | t) >>> 0;
      this.normalize();
    }
    return r;
  }
  private lenDecode(l: Len, posState: number): number {
    if (!this.bit(l.choice, 0)) return this.tree(l.low, posState << 3, 3);
    if (!this.bit(l.choice, 1)) return 8 + this.tree(l.mid, posState << 3, 3);
    return 16 + this.tree(l.high, 0, 8);
  }

  /** True when the coder has finished cleanly (code 0) — used to check the end of an LZMA2 chunk. */
  get rangeClean(): boolean { return this.code === 0; }

  /**
   * Decode until `outLimit` bytes in total have been produced, the input runs low (unless `final`), or the end marker.
   * Returns the number of bytes produced by this call.
   */
  decode(outLimit: number, final: boolean): number {
    const start = this.total, pbMask = (1 << this.pb) - 1, lpMask = (1 << this.lp) - 1, lc = this.lc;
    while (this.pending > 0 && this.total < outLimit) { this.putByte(this.getByte(this.rep0)); this.pending--; }
    while (this.total < outLimit && !this.ended) {
      if (!final && this.inEnd - this.ip < LZMA_MAX_SYMBOL_BYTES) break;
      if (final && this.ip > this.inEnd + 4) throw new Error('LZMA: поток кончился');
      const posState = this.total & pbMask;
      if (!this.bit(this.isMatch, (this.state << 4) + posState)) {
        const prev = this.filled ? this.getByte(0) : 0, base = 0x300 * (((this.total & lpMask) << lc) + (prev >> (8 - lc)));
        let sym = 1;
        if (this.state >= 7) {
          let match = this.getByte(this.rep0);
          while (sym < 0x100) {
            const mb = (match >> 7) & 1; match <<= 1;
            const b = this.bit(this.literal, base + ((1 + mb) << 8) + sym);
            sym = (sym << 1) | b;
            if (mb !== b) break;
          }
        }
        while (sym < 0x100) sym = (sym << 1) | this.bit(this.literal, base + sym);
        this.putByte(sym & 255);
        this.state = this.state < 4 ? 0 : this.state < 10 ? this.state - 3 : this.state - 6;
        continue;
      }
      let len: number;
      if (this.bit(this.isRep, this.state)) {
        if (!this.filled) throw new Error('LZMA: повтор в начале потока');
        if (!this.bit(this.isRepG0, this.state)) {
          if (!this.bit(this.isRep0Long, (this.state << 4) + posState)) {
            this.state = this.state < 7 ? 9 : 11;
            this.putByte(this.getByte(this.rep0));
            continue;
          }
        } else {
          let dist: number;
          if (!this.bit(this.isRepG1, this.state)) dist = this.rep1;
          else { if (!this.bit(this.isRepG2, this.state)) dist = this.rep2; else { dist = this.rep3; this.rep3 = this.rep2; } this.rep2 = this.rep1; }
          this.rep1 = this.rep0; this.rep0 = dist;
        }
        len = this.lenDecode(this.repLen, posState);
        this.state = this.state < 7 ? 8 : 11;
      } else {
        this.rep3 = this.rep2; this.rep2 = this.rep1; this.rep1 = this.rep0;
        len = this.lenDecode(this.len, posState);
        this.state = this.state < 7 ? 7 : 10;
        const slot = this.tree(this.posSlot, Math.min(len, 3) << 6, 6);
        if (slot < 4) this.rep0 = slot;
        else {
          const bits = (slot >> 1) - 1;
          let dist = ((2 | (slot & 1)) << bits) >>> 0;
          if (slot < 14) dist += this.reverse(this.posDec, dist - slot, bits);
          else { dist += this.direct(bits - 4) * 16; dist += this.reverse(this.align, 0, 4); }
          this.rep0 = dist >>> 0;
          if (this.rep0 === 0xffffffff) { this.ended = true; break; }
        }
      }
      len += 2;
      if (this.rep0 >= this.filled) throw new Error('LZMA: ссылка за начало словаря');
      while (len > 0 && this.total < outLimit) { this.putByte(this.getByte(this.rep0)); len--; }
      this.pending = len;
    }
    return this.total - start;
  }

  /** Copy the last `n` produced bytes out of the window. */
  tail(n: number): Uint8Array {
    const out = new Uint8Array(n);
    let p = this.wpos - n;
    if (p < 0) p += this.win.length;
    for (let i = 0; i < n; i++) { out[i] = this.win[p++]!; if (p === this.win.length) p = 0; }
    return out;
  }
}

/** Pulls input bytes on demand (a 7z packed stream, a part of a file). */
export interface ByteSource { read(max: number): Promise<Uint8Array | null> }

/** A stage that produces output in pieces; `null` at the end. */
export interface ByteStream { next(): Promise<Uint8Array | null> }

const STEP = 1 << 20;

/** Input buffer over a ByteSource for the LZMA decoder (keeps the unread tail when refilling). */
class InputBuffer {
  buf = new Uint8Array(0);
  pos = 0;
  eof = false;
  constructor(private src: ByteSource) {}
  get avail(): number { return this.buf.length - this.pos; }
  async need(n: number): Promise<void> {
    while (!this.eof && this.avail < n) {
      const more = await this.src.read(Math.max(STEP, n));
      if (!more || !more.length) { this.eof = true; break; }
      const nb = new Uint8Array(this.avail + more.length);
      nb.set(this.buf.subarray(this.pos));
      nb.set(more, this.avail);
      this.buf = nb; this.pos = 0;
    }
  }
}

/** 7z LZMA coder: props = 5 bytes (lc/lp/pb, u32 dictionary). `size` = unpacked size of the stream. */
export function lzmaStream(src: ByteSource, props: Uint8Array, size: number): ByteStream {
  const dict = props[1]! | (props[2]! << 8) | (props[3]! << 16) | (props[4]! * 2 ** 24);
  const dec = new LzmaDecoder(Math.min(Math.max(dict, 4096), Math.max(size, 4096)));
  dec.setProps(props[0]!);
  dec.resetState();
  const inb = new InputBuffer(src);
  let started = false;
  return {
    async next() {
      if (dec.total >= size || dec.ended) return null;
      await inb.need(LZMA_MAX_SYMBOL_BYTES * 4);
      dec.inp = inb.buf; dec.ip = inb.pos; dec.inEnd = inb.buf.length;
      if (!started) { dec.initRange(); started = true; }
      const before = dec.total;
      const limit = Math.min(size, dec.total + Math.min(STEP, dec.win.length));
      // keep decoding until the limit or the input runs low
      for (;;) {
        dec.decode(limit, inb.eof);
        inb.pos = dec.ip;
        if (dec.total >= limit || dec.ended || inb.eof) break;
        await inb.need(LZMA_MAX_SYMBOL_BYTES * 4);
        dec.inp = inb.buf; dec.ip = inb.pos; dec.inEnd = inb.buf.length;
      }
      const n = dec.total - before;
      if (!n) { if (dec.total < size && !dec.ended) throw new Error('LZMA: данные кончились раньше времени'); return null; }
      return dec.tail(n);
    },
  };
}

/** 7z LZMA2 coder: props = 1 byte (dictionary size code). */
export function lzma2Stream(src: ByteSource, props: Uint8Array, size: number): ByteStream {
  const p = props[0]! & 0x3f;
  const dict = p >= 40 ? 0xffffffff : (2 | (p & 1)) * 2 ** ((p >> 1) + 11);
  const dec = new LzmaDecoder(Math.min(dict, Math.max(size, 4096)));
  const inb = new InputBuffer(src);
  let done = false;
  return {
    async next() {
      if (done) return null;
      await inb.need(6);
      if (!inb.avail) { done = true; return null; }
      const c = inb.buf[inb.pos]!;
      if (c === 0) { done = true; return null; }
      if (c === 1 || c === 2) {
        await inb.need(3);
        const n = ((inb.buf[inb.pos + 1]! << 8) | inb.buf[inb.pos + 2]!) + 1;
        await inb.need(3 + n);
        if (inb.avail < 3 + n) throw new Error('LZMA2: обрезанный блок');
        if (c === 1) dec.resetDict();
        dec.putRaw(inb.buf, inb.pos + 3, n);
        inb.pos += 3 + n;
        return dec.tail(n);
      }
      if (c < 0x80) throw new Error(`LZMA2: неверный управляющий байт ${c}`);
      await inb.need(6);
      const unpacked = ((c & 0x1f) << 16) + (inb.buf[inb.pos + 1]! << 8) + inb.buf[inb.pos + 2]! + 1;
      const packed = (inb.buf[inb.pos + 3]! << 8) + inb.buf[inb.pos + 4]! + 1, mode = (c >> 5) & 3;
      const head = mode >= 2 ? 6 : 5;
      await inb.need(head + packed);
      if (inb.avail < head + packed) throw new Error('LZMA2: обрезанный блок');
      if (mode === 3) dec.resetDict();
      if (mode >= 2) dec.setProps(inb.buf[inb.pos + 5]!);
      if (mode >= 1) dec.resetState();
      dec.inp = inb.buf; dec.ip = inb.pos + head; dec.inEnd = dec.ip + packed;
      dec.initRange();
      const out = dec.decode(dec.total + unpacked, true);
      if (out !== unpacked) throw new Error('LZMA2: размер блока не совпал');
      inb.pos += head + packed;
      return dec.tail(unpacked);
    },
  };
}
