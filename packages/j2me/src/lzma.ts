// LZMA ("LZMA alone": 1 byte lc/lp/pb, u32 dictionary size, u64 unpacked size, then the range-coded stream), a direct
// port of the reference decoder (LzmaSpec.cpp, public domain). Gameloft packs of 2008 (K.O. Fighters…) use it.

class RangeDecoder {
  range = 0xffffffff; code = 0; p: number;
  constructor(readonly b: Uint8Array, p: number) {
    this.p = p + 1; // first byte is always 0
    for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | this.byte()) >>> 0;
  }
  byte() { return this.b[this.p++] ?? 0; }
  normalize() { if (this.range < 0x1000000) { this.range = (this.range << 8) >>> 0; this.code = ((this.code << 8) | this.byte()) >>> 0; } }
  direct(n: number) {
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
  bit(probs: Uint16Array, i: number) {
    const v = probs[i]!, bound = (this.range >>> 11) * v;
    let s: number;
    if (this.code < bound) { probs[i] = v + ((2048 - v) >>> 5); this.range = bound; s = 0; }
    else { probs[i] = v - (v >>> 5); this.code = (this.code - bound) >>> 0; this.range = (this.range - bound) >>> 0; s = 1; }
    this.normalize();
    return s;
  }
  tree(probs: Uint16Array, base: number, bits: number) { let m = 1; for (let i = 0; i < bits; i++) m = (m << 1) + this.bit(probs, base + m); return m - (1 << bits); }
  reverse(probs: Uint16Array, base: number, bits: number) { let m = 1, s = 0; for (let i = 0; i < bits; i++) { const b = this.bit(probs, base + m); m = (m << 1) + b; s |= b << i; } return s; }
}

const probs = (n: number) => new Uint16Array(n).fill(1024);

class LenDecoder {
  choice = probs(2); low = probs(16 << 3); mid = probs(16 << 3); high = probs(256);
  decode(rc: RangeDecoder, pos: number) {
    if (!rc.bit(this.choice, 0)) return rc.tree(this.low, pos << 3, 3);
    if (!rc.bit(this.choice, 1)) return 8 + rc.tree(this.mid, pos << 3, 3);
    return 16 + rc.tree(this.high, 0, 8);
  }
}

/** Decode an LZMA-alone stream starting at `p` (props byte); `size` overrides the header's unpacked size. */
export function lzmaDecode(b: Uint8Array, p = 0, size?: number): Uint8Array {
  let d = b[p]!;
  if (d >= 9 * 5 * 5) throw new Error('LZMA: неверные свойства');
  const lc = d % 9; d = (d / 9) | 0; const lp = d % 5, pb = (d / 5) | 0;
  const lo = b[p + 5]! | (b[p + 6]! << 8) | (b[p + 7]! << 16) | (b[p + 8]! << 24);
  const hi = b[p + 9]! | (b[p + 10]! << 8) | (b[p + 11]! << 16) | (b[p + 12]! << 24);
  const unpacked = size ?? (hi === -1 && lo === -1 ? -1 : (lo >>> 0) + hi * 2 ** 32);
  if (unpacked < 0 || unpacked > 256 * 1024 * 1024) throw new Error('LZMA: неизвестный или слишком большой размер');
  const out = new Uint8Array(unpacked);
  const rc = new RangeDecoder(b, p + 13);
  const literal = probs(0x300 << (lc + lp));
  const isMatch = probs(12 << 4), isRep = probs(12), isRepG0 = probs(12), isRepG1 = probs(12), isRepG2 = probs(12), isRep0Long = probs(12 << 4);
  const posSlot = probs(4 << 6), posDecoders = probs(115), align = probs(16);
  const lenDec = new LenDecoder(), repLenDec = new LenDecoder();
  let o = 0, state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0;
  const pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
  while (o < unpacked) {
    const posState = o & pbMask;
    if (!rc.bit(isMatch, (state << 4) + posState)) {
      const prev = o ? out[o - 1]! : 0, base = 0x300 * (((o & lpMask) << lc) + (prev >> (8 - lc)));
      let sym = 1;
      if (state >= 7) {
        let match = out[o - rep0 - 1]!;
        while (sym < 0x100) {
          const mb = (match >> 7) & 1; match <<= 1;
          const bit = rc.bit(literal, base + ((1 + mb) << 8) + sym);
          sym = (sym << 1) | bit;
          if (mb !== bit) break;
        }
      }
      while (sym < 0x100) sym = (sym << 1) | rc.bit(literal, base + sym);
      out[o++] = sym & 255;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let len: number;
    if (rc.bit(isRep, state)) {
      if (!o) throw new Error('LZMA: повтор в начале потока');
      if (!rc.bit(isRepG0, state)) {
        if (!rc.bit(isRep0Long, (state << 4) + posState)) { state = state < 7 ? 9 : 11; out[o] = out[o - rep0 - 1]!; o++; continue; }
      } else {
        let dist: number;
        if (!rc.bit(isRepG1, state)) dist = rep1;
        else { if (!rc.bit(isRepG2, state)) dist = rep2; else { dist = rep3; rep3 = rep2; } rep2 = rep1; }
        rep1 = rep0; rep0 = dist;
      }
      len = repLenDec.decode(rc, posState);
      state = state < 7 ? 8 : 11;
    } else {
      rep3 = rep2; rep2 = rep1; rep1 = rep0;
      len = lenDec.decode(rc, posState);
      state = state < 7 ? 7 : 10;
      const slot = rc.tree(posSlot, Math.min(len, 3) << 6, 6);
      if (slot < 4) rep0 = slot;
      else {
        const bits = (slot >> 1) - 1;
        let dist = ((2 | (slot & 1)) << bits) >>> 0;
        if (slot < 14) dist += rc.reverse(posDecoders, dist - slot, bits);
        else { dist += rc.direct(bits - 4) << 4; dist += rc.reverse(align, 0, 4); }
        rep0 = dist >>> 0;
        if (rep0 === 0xffffffff) break; // end marker
      }
    }
    len += 2;
    if (rep0 >= o) throw new Error('LZMA: ссылка за начало');
    for (; len > 0 && o < unpacked; len--, o++) out[o] = out[o - rep0 - 1]!;
  }
  return out;
}
