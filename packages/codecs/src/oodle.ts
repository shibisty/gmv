// Oodle Kraken decompression for gmv (Unreal Engine 4.27/5 IoStore containers and .pak files: S.T.A.L.K.E.R. 2 and others).
// Written for gmv as its own TypeScript code; behaviour checked against the ooz test set (Silesia corpus compressed with
// Kraken) and against BLAKE3 hashes of S.T.A.L.K.E.R. 2 IoStore chunks.
//
// Layers of the format, outside in:
//  - stream: 256 KB blocks (2-byte header: codec, flags), each one quantum (3-byte header: size, or a fill byte);
//  - quantum: 128 KB chunks; a chunk is either one entropy-coded byte stream or LZ data;
//  - LZ chunk: literals, commands, packed offsets and lengths (each an entropy-coded byte stream) and a bit stream with
//    the offset/length extra bits read from both ends;
//  - entropy-coded byte stream: raw, tANS, Huffman (3 or 6 interleaved LSB-first streams), RLE, or split into parts.
// Mermaid, Selkie and Leviathan are not supported (they throw).

export class OodleError extends Error {}
const fail = (what: string): never => { throw new OodleError(`Oodle: ${what}`); };
/** Internal: bad data in a sub-stream (turned into OodleError at the top). */
class Bad extends Error {}
const bad = (): never => { throw new Bad(); };

const be24 = (u: Uint8Array, p: number) => (u[p]! << 16) | (u[p + 1]! << 8) | u[p + 2]!;
const le16 = (u: Uint8Array, p: number) => u[p]! | (u[p + 1]! << 8);
const zigzag = (v: number) => (v & 1 ? -((v + 1) >> 1) : v >> 1);
const log2 = (x: number) => 31 - Math.clz32(x);

// ------------------------------------------------------------------------------------------------ MSB-first bits

/**
 * MSB-first bit reader over buf[lo, hi): forwards from `lo` or backwards from `hi` (then the bytes are taken from the end).
 * The window holds the next `n` bits at its top; bytes outside the range read as zero.
 */
class Bits {
  w = 0;
  n = 0;
  p: number;
  constructor(readonly buf: Uint8Array, readonly lo: number, readonly hi: number, readonly back = false) {
    this.p = back ? hi : lo;
  }
  private fill(): void {
    while (this.n <= 24) {
      let byte = 0;
      if (this.back) { this.p--; if (this.p >= this.lo) byte = this.buf[this.p]!; }
      else { if (this.p < this.hi) byte = this.buf[this.p]!; this.p++; }
      this.w = (this.w | (byte << (24 - this.n))) >>> 0;
      this.n += 8;
    }
  }
  /** The window with at least 25 valid bits. */
  peek(): number { if (this.n < 25) this.fill(); return this.w; }
  peekBits(k: number): number { return k ? this.peek() >>> (32 - k) : 0; }
  skip(k: number): void { if (this.n < k) this.fill(); this.w = k >= 32 ? 0 : (this.w << k) >>> 0; this.n -= k; }
  /** k bits, 0 ≤ k ≤ 24. */
  take(k: number): number { if (!k) return 0; const v = this.peek() >>> (32 - k); this.skip(k); return v; }
  /** k bits, 0 ≤ k ≤ 32. */
  takeLong(k: number): number { return k <= 24 ? this.take(k) : this.take(24) * 2 ** (k - 24) + this.take(k - 24); }
  bit(): number { return this.take(1); }
  /** Number of leading zero bits of the window. */
  zeros(): number { return Math.clz32(this.peek()); }
  /** Byte position after the bits read so far (partial bytes count as read). */
  pos(): number { return this.back ? this.p + (this.n >> 3) : this.p - (this.n >> 3); }
  /** Value with an implicit leading 1: k more bits after it. */
  withOne(k: number): number { return 2 ** k + this.take(k); }
}

// ------------------------------------------------------------------------------------------------ Huffman

const MAX_CODE = 11;
const REVERSE11 = (() => { const t = new Uint16Array(2048); for (let i = 0; i < 2048; i++) { let r = 0; for (let k = 0; k < 11; k++) if (i & (1 << k)) r |= 1 << (10 - k); t[i] = r; } return t; })();

/** Symbols collected per code length, in the order they were read (that order is the canonical order inside a length). */
type ByLength = number[][];
const emptyLengths = (): ByLength => Array.from({ length: MAX_CODE + 1 }, () => []);

/** Truncated binary value in [0, 2·min(257 − n, n)): how many extra range entries follow the code lengths. */
function rangeEntries(b: Bits, numSymbols: number): number {
  if (numSymbols === 256) return 0;
  const x = 2 * Math.min(257 - numSymbols, numSymbols);
  const y = log2(x - 1) + 1, v = b.peekBits(y), z = (1 << y) - x;
  if (v >> 1 >= z) { b.skip(y); return v - z; }
  b.skip(y - 1);
  return v >> 1;
}

/** Unary values (zeros ended by a one) — the "Rice" lengths that follow the header bits. */
function unary(b: Bits, count: number, end: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    let z = 0;
    while (!b.bit()) { if (++z > 4096 || b.pos() > end) bad(); }
    out.push(z);
  }
  return out;
}

/**
 * Symbols as runs: `entries` values after the code lengths describe gaps and run sizes (each a bit count, then that many
 * bits with an implicit leading 1). Returns the symbol of each of the numSymbols positions.
 */
function symbolRuns(b: Bits, numSymbols: number, entries: number, vals: number[], at: number): number[] {
  let sym = 0, i = at, used = 0;
  const runs: Array<[number, number]> = [];
  if (entries & 1) { const v = vals[i++]!; if (v >= 8) bad(); sym = b.withOne(v + 1) - 1; }
  for (let r = 0; r < entries >> 1; r++) {
    const a = vals[i]!, c = vals[i + 1]!;
    if (a >= 9 || c >= 8) bad();
    const num = b.withOne(a), gap = b.withOne(c + 1) - 1;
    runs.push([sym, num]);
    used += num; sym += num + gap; i += 2;
  }
  if (sym >= 256 || used >= numSymbols || sym + numSymbols - used > 256) bad();
  runs.push([sym, numSymbols - used]);
  const out: number[] = [];
  for (const [s, n] of runs) for (let k = 0; k < n; k++) out.push(s + k);
  return out;
}

/** Code lengths, scheme with Golomb-coded deltas around a running average and symbol runs. */
function lengthsRice(b: Bits, end: number, by: ByLength): number {
  const forced = b.take(2), numSymbols = b.take(8) + 1;
  const entries = rangeEntries(b, numSymbols);
  const vals = unary(b, numSymbols + entries, end);
  for (let i = 0; i < numSymbols; i++) vals[i] = vals[i]! * (1 << forced) + b.take(forced);
  const lens: number[] = [];
  let avg = 0x1e;
  for (let i = 0; i < numSymbols; i++) {
    const v = zigzag(vals[i]!), len = v + (avg >> 2) + 1;
    if (len < 1 || len > MAX_CODE) bad();
    lens.push(len);
    avg += v;
  }
  const syms = symbolRuns(b, numSymbols, entries, vals, numSymbols);
  syms.forEach((s, i) => by[lens[i]!]!.push(s));
  return numSymbols;
}

/** Code lengths, older scheme: gamma-coded symbol gaps and run sizes, Elias-like length deltas; or an explicit list. */
function lengthsGamma(b: Bits, by: ByLength): number {
  if (b.bit()) {
    const forced = b.take(2), minWindow = (2 ** (31 - (20 >>> forced))) >>> 0;
    let sym = 0, count = 0, avg4 = 32, first = b.bit() === 1;
    const gamma = () => { const w = b.peek(); if (!(w & 0xff000000)) bad(); return b.take(2 * (Math.clz32(w) + 1)) - 1; };
    for (;;) {
      if (!first) { sym += gamma(); if (sym >= 256) break; }
      first = false;
      const run = gamma();
      if (sym + run > 256) bad();
      count += run;
      for (let k = 0; k < run; k++) {
        const w = b.peek();
        if (w < minWindow) bad();
        const z = Math.clz32(w);
        const v = b.take(z + forced + 1) + (z - 1) * (1 << forced);
        const len = zigzag(v) + ((avg4 + 2) >> 2);
        if (len < 1 || len > MAX_CODE) bad();
        avg4 = len + ((3 * avg4 + 2) >> 2);
        by[len]!.push(sym++);
      }
      if (sym === 256) break;
    }
    if (sym !== 256 || count < 2) bad();
    return count;
  }
  const n = b.take(8);
  if (!n) bad();
  if (n === 1) { by[1]!.push(b.take(8)); return 1; }
  const lenBits = b.take(3);
  if (lenBits > 4) bad();
  for (let i = 0; i < n; i++) {
    const s = b.take(8), len = b.take(lenBits) + 1;
    if (len > MAX_CODE) bad();
    by[len]!.push(s);
  }
  return n;
}

/** Decode table indexed by the next 11 bits taken LSB-first: symbol and code length. */
interface Table { sym: Uint8Array; len: Uint8Array }

function canonicalTable(by: ByLength): Table {
  const sym = new Uint8Array(2048), len = new Uint8Array(2048);
  let code = 0;
  for (let l = 1; l <= MAX_CODE; l++) {
    const span = 1 << (MAX_CODE - l);
    for (const s of by[l]!) {
      if (code + span > 2048) bad();
      for (let k = 0; k < span; k++) { const i = REVERSE11[code + k]!; sym[i] = s; len[i] = l; }
      code += span;
    }
  }
  if (code !== 2048) bad();
  return { sym, len };
}

/** LSB-first cursor over a byte range read forwards (step 1) or backwards (step −1), bytes past `limit()` read as zero. */
class LsbCursor {
  bits = 0;
  constructor(private readonly buf: Uint8Array, readonly start: number, private readonly step: 1 | -1, private readonly limit: () => number) {}
  /** First byte not yet (even partly) read: start ± ceil(bits / 8). */
  ptr(): number { return this.start + this.step * ((this.bits + 7) >> 3); }
  private byte(k: number): number {
    const i = this.step === 1 ? this.start + k : this.start - 1 - k;
    const lim = this.limit();
    return (this.step === 1 ? i < lim : i >= lim) ? this.buf[i]! : 0;
  }
  peek11(): number {
    const k = this.bits >> 3;
    return ((this.byte(k) | (this.byte(k + 1) << 8) | (this.byte(k + 2) << 16)) >> (this.bits & 7)) & 0x7ff;
  }
  take(t: Table): number { const i = this.peek11(); this.bits += t.len[i]!; return t.sym[i]!; }
}

/** Three streams: A forwards from `a` to `m`, then alternately C backwards from `e` and B forwards from `m`. */
function huffman3(buf: Uint8Array, a: number, m: number, e: number, out: Uint8Array, o: number, oEnd: number, t: Table): void {
  if (a > m || m > e) bad();
  let bc: LsbCursor, cc: LsbCursor;
  const A = new LsbCursor(buf, a, 1, () => m);
  bc = new LsbCursor(buf, m, 1, () => cc.ptr());
  cc = new LsbCursor(buf, e, -1, () => bc.ptr());
  while (o < oEnd) {
    out[o++] = A.take(t);
    if (o < oEnd) out[o++] = cc.take(t);
    if (o < oEnd) out[o++] = bc.take(t);
    if (A.ptr() > m || bc.ptr() > cc.ptr()) bad();
  }
  if (A.ptr() !== m || bc.ptr() !== cc.ptr()) bad();
}

/** Huffman byte stream: code lengths, then 3 (kind 1) or 6 (kind 2: two halves) interleaved streams. */
function huffman(buf: Uint8Array, src: number, end: number, out: Uint8Array, size: number, kind: 1 | 2): void {
  const b = new Bits(buf, src, end);
  const by = emptyLengths();
  let n: number;
  if (!b.bit()) n = lengthsGamma(b, by);
  else if (!b.bit()) n = lengthsRice(b, end, by);
  else return bad();
  let p = b.pos();
  if (p > end) bad();
  if (n === 1) {
    const s = by.find((l) => l.length)![0]!;
    out.fill(s, 0, size);
    return;
  }
  const t = canonicalTable(by);
  if (kind === 1) {
    if (p + 3 > end) bad();
    const first = le16(buf, p);
    p += 2;
    huffman3(buf, p, p + first, end, out, 0, size, t);
    return;
  }
  if (p + 6 > end) bad();
  const half = (size + 1) >> 1;
  const second = buf[p]! | (buf[p + 1]! << 8) | (buf[p + 2]! << 16);
  p += 3;
  if (second > end - p) bad();
  const m = p + second;
  const left = le16(buf, p);
  p += 2;
  if (m - p < left + 2 || end - m < 3) bad();
  const right = le16(buf, m);
  if (end - (m + 2) < right + 2) bad();
  huffman3(buf, p, p + left, m, out, 0, half, t);
  huffman3(buf, m + 2, m + 2 + right, end, out, half, size, t);
}

// ------------------------------------------------------------------------------------------------ tANS

interface TansTable { sym: Uint8Array; bits: Uint8Array; base: Uint16Array }

/** Symbol weights (sum 2^L): explicit list, or Golomb-coded around a running average with symbol runs. */
function tansWeights(b: Bits, end: number, L: number): Array<[number, number]> {
  const total = 2 ** L;
  const out: Array<[number, number]> = [];
  if (b.bit()) {
    const q = b.take(3), numSymbols = b.take(8) + 1;
    if (numSymbols < 2) bad();
    const entries = rangeEntries(b, numSymbols);
    const vals = unary(b, numSymbols + entries, end);
    const syms = symbolRuns(b, numSymbols, entries, vals, numSymbols);
    let avg = 6, sum = 0;
    syms.forEach((s, i) => {
      const extra = q + vals[i]!;
      if (extra > 15) bad();
      let v = b.withOne(extra) - (1 << q);
      const a4 = avg >> 2;
      let lim = 2 * a4;
      if (v <= lim) v = a4 + zigzag(v);
      if (lim > v) lim = v;
      v += 1;
      avg += lim - a4;
      out.push([s, v]);
      sum += v;
    });
    if (sum !== total) bad();
    return out;
  }
  let count = b.take(3) + 1;
  const deltaBits = b.take(log2(L) + 1);
  if (!deltaBits || deltaBits > L) bad();
  const seen = new Set<number>();
  let weight = 0, sum = 0;
  while (count--) {
    const s = b.take(8);
    if (seen.has(s)) bad();
    weight += b.take(deltaBits);
    if (!weight) bad();
    seen.add(s);
    out.push([s, weight]);
    sum += weight;
  }
  const last = b.take(8);
  if (seen.has(last) || total - sum < weight || total - sum <= 1) bad();
  out.push([last, total - sum]);
  return out.sort((x, y) => x[0] - y[0]);
}

/**
 * Decode table: weight-1 symbols take the last slots; the other slots are four interleaved quarters, and each symbol
 * of weight w puts its states w..2w−1 into the quarters in turn (quarter j gets (w + ((sum − j − 1) & 3)) >> 2 of them,
 * sum = weights of the symbols before it). State k reads L − ⌊log2 k⌋ bits and adds (k << bits) mod 2^L.
 */
function tansTable(weights: Array<[number, number]>, L: number): TansTable {
  const size = 1 << L;
  const t: TansTable = { sym: new Uint8Array(size), bits: new Uint8Array(size), base: new Uint16Array(size) };
  const ones = weights.filter(([, w]) => w === 1), rest = weights.filter(([, w]) => w > 1);
  const left = size - ones.length;
  ones.forEach(([s], i) => { t.sym[left + i] = s; t.bits[left + i] = L; t.base[left + i] = 0; });
  const q = left >> 2, ptr = [0, 0, 0, 0];
  for (let j = 1; j < 4; j++) ptr[j] = ptr[j - 1]! + q + ((left & 3) > j - 1 ? 1 : 0);
  let sum = 0;
  for (const [s, w] of rest) {
    let k = w;
    for (let j = 0; j < 4; j++) {
      for (let c = (w + ((sum - j - 1) & 3)) >> 2; c > 0; c--, k++) {
        const slot = ptr[j]!++, nb = L - log2(k);
        t.sym[slot] = s; t.bits[slot] = nb; t.base[slot] = (k * 2 ** nb) & (size - 1);
      }
    }
    sum += w;
  }
  return t;
}

/** LSB-first bit cursor with an absolute position (forwards from `start` or backwards from it). */
class LsbBits {
  bits = 0;
  constructor(private readonly buf: Uint8Array, private readonly start: number, private readonly step: 1 | -1) {}
  take(k: number): number {
    let v = 0;
    for (let got = 0; got < k;) {
      const byteIdx = this.bits >> 3, off = this.bits & 7, n = Math.min(8 - off, k - got);
      const i = this.step === 1 ? this.start + byteIdx : this.start - 1 - byteIdx;
      const byte = i >= 0 && i < this.buf.length ? this.buf[i]! : 0;
      v += ((byte >> off) & ((1 << n) - 1)) * 2 ** got;
      got += n; this.bits += n;
    }
    return v;
  }
  ptr(): number { return this.start + this.step * ((this.bits + 7) >> 3); }
}

/** tANS byte stream: five states, read alternately from a forward and a backward bit stream; the last five bytes are the final states. */
function tans(buf: Uint8Array, src: number, end: number, out: Uint8Array, size: number): void {
  if (end - src < 8 || size < 5) bad();
  const b = new Bits(buf, src, end);
  if (b.bit()) bad();
  const L = b.take(2) + 8;
  const t = tansTable(tansWeights(b, end, L), L);
  const start = b.pos();
  if (start >= end) bad();
  const F = new LsbBits(buf, start, 1), B = new LsbBits(buf, end, -1);
  const st = [F.take(L), B.take(L), F.take(L), B.take(L), F.take(L)];
  const last = size - 5;
  let o = 0;
  const step = (i: number, r: LsbBits) => {
    const s = st[i]!;
    out[o++] = t.sym[s]!;
    st[i] = r.take(t.bits[s]!) + t.base[s]!;
  };
  outer: for (;;) {
    for (const r of [F, B]) for (let i = 0; i < 5; i++) { if (o >= last) break outer; step(i, r); }
  }
  if (F.ptr() !== B.ptr()) bad();
  for (let i = 0; i < 5; i++) { if (st[i]! > 255) bad(); out[last + i] = st[i]!; }
}

// ------------------------------------------------------------------------------------------------ RLE and splits

/** RLE: literal bytes from the front, commands from the back (optionally entropy-coded at the front). */
function rle(buf: Uint8Array, src: number, end: number, out: Uint8Array, size: number): void {
  if (end - src <= 1) { if (end - src !== 1) bad(); out.fill(buf[src]!, 0, size); return; }
  let cmd = buf, lp = src + 1, cp = end;
  if (buf[src]) {
    const head = byteStream(buf, src, end, 0x7fffffff);
    const rest = buf.subarray(src + head.used, end);
    cmd = new Uint8Array(head.data.length + rest.length);
    cmd.set(head.data); cmd.set(rest, head.data.length);
    lp = 0; cp = cmd.length;
  }
  let o = 0, fillByte = 0;
  const emit = (copy: number, run: number) => {
    if (size - o < copy + run || cp - lp < copy) bad();
    out.set(cmd.subarray(lp, lp + copy), o); lp += copy; o += copy;
    out.fill(fillByte, o, o + run); o += run;
  };
  while (lp < cp) {
    const c = cmd[cp - 1]!;
    if (c === 0 || c >= 0x30) { cp--; emit((~c) & 15, c >> 4); }
    else if (c >= 0x10) { const v = le16(cmd, cp - 2) - 4096; cp -= 2; emit(v & 0x3f, v >> 6); }
    else if (c === 1) { fillByte = cmd[lp++]!; cp--; }
    else if (c >= 9) { const v = (le16(cmd, cp - 2) - 0x8ff) * 128; cp -= 2; emit(0, v); }
    else { const v = (le16(cmd, cp - 2) - 511) * 64; cp -= 2; emit(v, 0); }
  }
  if (lp !== cp || o !== size) bad();
}

/** Parts interleaved from several entropy-coded pools, by an index/length plan (used for split byte streams). */
function multiArray(buf: Uint8Array, src: number, end: number, capacity: number, outputs: number): { arrays: Uint8Array[]; used: number } {
  const org = src;
  if (end - src < 4) bad();
  const head = buf[src++]!;
  if (!(head & 0x80)) bad();
  const pools = head & 0x3f;
  if (!pools) {
    const arrays: Uint8Array[] = [];
    let total = 0;
    for (let i = 0; i < outputs; i++) { const d = byteStream(buf, src, end, capacity - total); arrays.push(d.data); total += d.data.length; src += d.used; }
    return { arrays, used: src - org };
  }
  const pool: Uint8Array[] = [], taken: number[] = [];
  let total = 0;
  for (let i = 0; i < pools; i++) { const d = byteStream(buf, src, end, 0x7fffffff); pool.push(d.data); taken.push(0); total += d.data.length; src += d.used; }
  if (end - src < 3) bad();
  const flags = le16(buf, src);
  src += 2;
  const numIdx = streamSize(buf, src, end, total);
  if (numIdx - outputs < 1) bad();
  const packed = (flags & 0x8000) !== 0;
  let idx: Uint8Array, bitsOf: Uint8Array, numLens: number;
  if (packed) {
    const d = byteStream(buf, src, end, numIdx);
    if (d.data.length !== numIdx) bad();
    src += d.used;
    idx = d.data.map((x) => x & 15); bitsOf = d.data.map((x) => x >> 4);
    numLens = numIdx;
  } else {
    numLens = numIdx - outputs;
    if (numLens < 1) bad();
    const d1 = byteStream(buf, src, end, numIdx);
    if (d1.data.length !== numIdx) bad();
    src += d1.used;
    const d2 = byteStream(buf, src, end, numLens);
    if (d2.data.length !== numLens) bad();
    src += d2.used;
    idx = d1.data; bitsOf = d2.data;
    if (bitsOf.some((x) => x > 16)) bad();
  }
  const extraBytes = flags & 0x3fff;
  if (end - src < extraBytes) bad();
  const stop = src + extraBytes;
  // lengths: bit counts from bitsOf, each value with an implicit leading 1, alternately from both ends of [src, stop)
  const fw = new Bits(buf, src, stop), bw = new Bits(buf, src, stop, true);
  const lens = new Array<number>(numLens);
  for (let i = 0; i < numLens; i++) lens[i] = (i & 1 ? bw : fw).withOne(bitsOf[i]!);
  if (idx[numIdx - 1]) bad();
  let ii = 0, li = 0, produced = 0;
  const arrays: Uint8Array[] = [];
  for (let a = 0; a < outputs; a++) {
    const parts: Uint8Array[] = [];
    for (;;) {
      if (ii >= numIdx) bad();
      const from = idx[ii++]!;
      if (!from) break;
      if (from > pools || li >= numLens) bad();
      const n = lens[li++]!, p = pool[from - 1]!, at = taken[from - 1]!;
      if (n > p.length - at || n > capacity - produced) bad();
      parts.push(p.subarray(at, at + n));
      taken[from - 1] = at + n;
      produced += n;
    }
    if (packed) li++;
    const arr = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
    let o = 0;
    for (const x of parts) { arr.set(x, o); o += x.length; }
    arrays.push(arr);
  }
  if (ii !== numIdx || li !== numLens || pool.some((p, i) => taken[i] !== p.length)) bad();
  return { arrays, used: stop - org };
}

/** Split byte stream: several byte streams one after another, or a multi-array with one output. */
function split(buf: Uint8Array, src: number, end: number, out: Uint8Array, size: number): void {
  if (end - src < 6) bad();
  const n = buf[src]! & 0x7f;
  if (n < 2) bad();
  if (buf[src]! & 0x80) {
    const r = multiArray(buf, src, end, size, 1);
    if (r.arrays[0]!.length !== size || r.used !== end - src) bad();
    out.set(r.arrays[0]!);
    return;
  }
  let p = src + 1, o = 0;
  for (let i = 0; i < n; i++) { const d = byteStream(buf, p, end, size - o); out.set(d.data, o); o += d.data.length; p += d.used; }
  if (o !== size || p !== end) bad();
}

// ------------------------------------------------------------------------------------------------ byte streams

interface Header { type: number; raw: boolean; size: number; packed: number; head: number }

/** Header of an entropy-coded byte stream: type (high nibble bits), sizes in 2/3 (raw) or 3/5 (coded) bytes. */
function header(buf: Uint8Array, src: number, end: number, capacity: number): Header {
  if (end - src < 2) bad();
  const b0 = buf[src]!, type = (b0 >> 4) & 7;
  if (type === 0) {
    let size: number, head: number;
    if (b0 >= 0x80) { size = le16be(buf, src) & 0xfff; head = 2; }
    else { if (end - src < 3) bad(); size = be24(buf, src); if (size & ~0x3ffff) bad(); head = 3; }
    if (size > capacity || end - src - head < size) bad();
    return { type, raw: true, size, packed: size, head };
  }
  if (type > 5) bad();
  let packed: number, size: number, head: number;
  if (b0 >= 0x80) {
    if (end - src < 3) bad();
    const v = be24(buf, src);
    packed = v & 0x3ff; size = packed + ((v >> 10) & 0x3ff) + 1; head = 3;
  } else {
    if (end - src < 5) bad();
    const v = ((buf[src + 1]! << 24) | (buf[src + 2]! << 16) | (buf[src + 3]! << 8) | buf[src + 4]!) >>> 0;
    packed = v & 0x3ffff; size = (((v >>> 18) | (b0 << 14)) & 0x3ffff) + 1; head = 5;
    if (packed >= size) bad();
  }
  if (end - src - head < packed || size > capacity) bad();
  return { type, raw: false, size, packed, head };
}
const le16be = (u: Uint8Array, p: number) => (u[p]! << 8) | u[p + 1]!;

const streamSize = (buf: Uint8Array, src: number, end: number, capacity: number): number => header(buf, src, end, capacity).size;

/** One entropy-coded byte stream: its bytes and the number of source bytes it took. */
function byteStream(buf: Uint8Array, src: number, end: number, capacity: number): { data: Uint8Array; used: number } {
  const h = header(buf, src, end, capacity);
  const p = src + h.head, used = h.head + h.packed;
  if (h.raw) return { data: buf.subarray(p, p + h.size), used };
  const out = new Uint8Array(h.size);
  const e = p + h.packed;
  switch (h.type) {
    case 1: tans(buf, p, e, out, h.size); break;
    case 2: huffman(buf, p, e, out, h.size, 1); break;
    case 4: huffman(buf, p, e, out, h.size, 2); break;
    case 3: rle(buf, p, e, out, h.size); break;
    case 5: split(buf, p, e, out, h.size); break;
  }
  return { data: out, used };
}

// ------------------------------------------------------------------------------------------------ LZ

/** Offset from a packed byte: 4–19 extra bits (implicit leading 1) for near offsets, or a long form with 12 more bits. */
function distance(b: Bits, v: number): number {
  if (v < 0xf0) return b.withOne((v >> 4) + 4) * 16 + (v & 15) - 248;
  const hi = b.withOne(v - 0xf0 + 4);
  return 8322816 + hi * 4096 + b.take(12);
}

/** Long length: a run of zeros (at most 12), then a value of that many + 7 bits with a leading 1, minus 64. */
function longLength(b: Bits): number {
  const w = b.peek();
  if (!w) bad();
  const z = Math.clz32(w);
  if (z > 12) bad();
  b.skip(z);
  return b.take(z + 7) - 64;
}

interface LzParts { lit: Uint8Array; cmd: Uint8Array; offs: number[]; lens: number[] }

function lzParts(buf: Uint8Array, src: number, end: number, dst: Uint8Array, d: number, size: number, atStart: boolean): LzParts {
  if (end - src < 13) bad();
  if (atStart) { dst.set(buf.subarray(src, src + 8), d); src += 8; }
  if (buf[src]! & 0x80) bad(); // "excess bytes" streams: not used by Kraken encoders seen so far
  const lit = byteStream(buf, src, end, size); src += lit.used;
  const cmd = byteStream(buf, src, end, size); src += cmd.used;
  if (end - src < 3) bad();
  let scale = 0, extra: Uint8Array | null = null;
  if (buf[src]! & 0x80) scale = buf[src++]! - 127;
  const po = byteStream(buf, src, end, cmd.data.length); src += po.used;
  if (scale > 1) { const x = byteStream(buf, src, end, po.data.length); if (x.data.length !== po.data.length) bad(); extra = x.data; src += x.used; }
  const pl = byteStream(buf, src, end, size >> 2); src += pl.used;
  // extra bits: offsets and long lengths alternately from both ends of the rest of the chunk
  const fw = new Bits(buf, src, end), bw = new Bits(buf, src, end, true);
  const w = bw.peek();
  if (w < 0x2000) bad();
  const z = Math.clz32(w);
  bw.skip(z);
  const nLong = bw.take(z + 1) - 1;
  if (nLong > 512) bad();
  const offs: number[] = [];
  po.data.forEach((v, i) => {
    const b = i & 1 ? bw : fw;
    if (!scale) offs.push(-distance(b, v));
    else {
      const e = v >> 3;
      if (e > 26) bad();
      const o = 8 - ((8 + (v & 7)) * 2 ** e + b.takeLong(e));
      offs.push(scale === 1 ? o : scale * o - extra![i]!);
    }
  });
  const longs: number[] = [];
  for (let i = 0; i < nLong; i++) longs.push(longLength(i & 1 ? bw : fw));
  if (fw.pos() !== bw.pos()) bad();
  let u = 0;
  const lens = Array.from(pl.data, (v) => { if (v === 255) { if (u >= nLong) bad(); v = longs[u++]! + 255; } return v + 3; });
  if (u !== nLong) bad();
  return { lit: lit.data, cmd: cmd.data, offs, lens };
}

/** Copy a match; for distances under 8 the bytes are copied in groups of 8 read before writing (as the format expects). */
function copyMatch(dst: Uint8Array, d: number, dist: number, n: number): void {
  if (dist >= n) { dst.copyWithin(d, d - dist, d - dist + n); return; }
  if (dist >= 8) { for (let i = 0; i < n; i++) dst[d + i] = dst[d + i - dist]!; return; }
  for (let i = 0; i < n; i += 8) {
    const g = dst.slice(d - dist + i, d - dist + i + 8);
    dst.set(g.subarray(0, Math.min(8, n - i)), d + i);
  }
}

/** Run the LZ commands over dst[start, end): literals (delta-coded against the last match in mode 0), then a match. */
function lzRuns(mode: number, dst: Uint8Array, start: number, end: number, z: LzParts): void {
  const recent = [8, 8, 8];
  let d = start, lp = 0, li = 0, oi = 0, last = 8;
  const literals = (n: number) => {
    if (lp + n > z.lit.length || d + n > end) bad();
    if (mode === 0) for (let i = 0; i < n; i++) dst[d + i] = (z.lit[lp + i]! + dst[d + i - last]!) & 255;
    else dst.set(z.lit.subarray(lp, lp + n), d);
    d += n; lp += n;
  };
  for (const c of z.cmd) {
    let lit = c & 3, len = (c >> 2) & 15;
    const which = c >> 6;
    if (lit === 3) { if (li >= z.lens.length) bad(); lit = z.lens[li++]!; }
    literals(lit);
    let dist: number;
    if (which === 3) { if (oi >= z.offs.length) bad(); dist = -z.offs[oi++]!; recent.pop(); recent.unshift(dist); }
    else { dist = recent[which]!; recent.splice(which, 1); recent.unshift(dist); }
    last = dist;
    if (dist <= 0 || dist > d) bad();
    if (len === 15) { if (li >= z.lens.length) bad(); len = 14 + z.lens[li++]!; } else len += 2;
    if (len > end - d) bad();
    copyMatch(dst, d, dist, len);
    d += len;
  }
  if (oi !== z.offs.length || li !== z.lens.length) bad();
  if (end - d !== z.lit.length - lp) bad();
  literals(end - d);
}

/** One quantum: 128 KB chunks, each an entropy-coded byte stream or LZ data. Returns the source bytes used. */
function quantum(dst: Uint8Array, d: number, dEnd: number, buf: Uint8Array, src: number, end: number): number {
  const org = src;
  while (d < dEnd) {
    const count = Math.min(dEnd - d, 0x20000);
    if (end - src < 4) bad();
    const h = be24(buf, src);
    let used: number;
    if (!(h & 0x800000)) {
      const s = byteStream(buf, src, end, count);
      if (s.data.length !== count) bad();
      dst.set(s.data, d);
      used = s.used;
    } else {
      src += 3;
      used = h & 0x7ffff;
      const mode = (h >> 19) & 15;
      if (end - src < used) bad();
      if (used < count) {
        if (mode > 1) bad();
        const atStart = d === 0;
        const z = lzParts(buf, src, src + used, dst, d, count, atStart);
        lzRuns(mode, dst, d + (atStart ? 8 : 0), d + count, z);
      } else if (used > count || mode !== 0) bad();
      else dst.set(buf.subarray(src, src + count), d);
    }
    src += used;
    d += count;
  }
  return src - org;
}

const CODECS: Record<number, string> = { 6: 'Kraken', 8: 'Mermaid', 10: 'Mermaid', 11: 'Selkie', 12: 'Leviathan', 5: 'LZNA', 9: 'Hydra' };

/**
 * Decompress an Oodle stream of known output size (Kraken). Throws OodleError on other codecs or bad data.
 * Matches may reach back into earlier blocks of the same call.
 */
export function oodleDecompress(src: Uint8Array, size: number): Uint8Array {
  const dst = new Uint8Array(size);
  let s = 0, o = 0, codec = 0, stored = false, crc = false;
  try {
    while (o < size) {
      if ((o & 0x3ffff) === 0) {
        if (src.length - s < 2) fail('данные обрываются');
        const b0 = src[s]!, b1 = src[s + 1]!;
        if ((b0 & 0xf) !== 0xc || (b0 >> 4) & 3) fail('неверный заголовок блока');
        stored = ((b0 >> 6) & 1) === 1;
        codec = b1 & 0x7f;
        crc = b1 >> 7 === 1;
        s += 2;
      }
      const n = Math.min(0x40000, size - o);
      if (stored) {
        if (src.length - s < n) fail('данные обрываются');
        dst.set(src.subarray(s, s + n), o);
        s += n; o += n;
        continue;
      }
      if (codec !== 6) fail(`${CODECS[codec] ?? `кодек ${codec}`} пока не поддерживается`);
      if (src.length - s < 3) fail('данные обрываются');
      const h = be24(src, s), q = h & 0x3ffff;
      if (q === 0x3ffff) {
        if (h >> 18 !== 1) fail('неверный заголовок кванта');
        dst.fill(src[s + 3]!, o, o + n);
        s += 4; o += n;
        continue;
      }
      const packed = q + 1;
      s += crc ? 6 : 3;
      if (src.length - s < packed) fail('данные обрываются');
      if (packed > n) fail('неверный размер кванта');
      if (packed === n) dst.set(src.subarray(s, s + n), o);
      else if (quantum(dst, o, o + n, src, s, s + packed) !== packed) fail('повреждённые данные Kraken');
      s += packed; o += n;
    }
  } catch (e) {
    if (e instanceof Bad) fail('повреждённые данные Kraken');
    throw e;
  }
  return dst;
}
