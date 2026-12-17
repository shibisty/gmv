// RAR 2.9 / 3.x decompression (archives of WinRAR 3–4, the "RAR4" format): Huffman-coded LZ with differential tables,
// PPMd var.H blocks and the standard RarVM filters (E8, E8E9, DELTA, RGB, AUDIO), recognised by their program fingerprint,
// as libarchive (BSD) does — arbitrary RarVM programs are not run. Written after libarchive's archive_read_support_format_rar.c
// and the public descriptions of the format; the code here is our own.
//
// One Rar3Unpacker serves a whole solid run: window, tables, PPMd model and filter programs carry over from file to file.
import { crc32 } from '../writers/zip';
import { Ppmd7, RarRangeDecoder } from './ppmd7';
import { Table, type RarSource } from './rar5';

const MAIN = 299, OFFS = 60, LOW = 17, LEN = 28, TOTAL = MAIN + OFFS + LOW + LEN;
const LBASE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224];
const LBITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5];
const DBITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15, 16, 16,
  16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18];
const DBASE: number[] = [];
for (let i = 0, b = 0; i < DBITS.length; i++) { DBASE.push(b); b += 2 ** DBITS[i]!; }
const SBASE = [0, 4, 8, 16, 32, 64, 128, 192], SBITS = [2, 2, 3, 4, 5, 6, 6, 6];

const WINDOW = 0x400000; // RAR 3 dictionaries are at most 4 MB
const MARGIN = 0x14000; // input kept ahead of the decoder: a filter record is at most 64 KB
const VM_SIZE = 0x40000, WORK_SIZE = 0x3c000;

interface Prog { fingerprint: number; usage: number; oldLength: number }
interface Filter { prog: Prog; start: number; length: number; regs: number[] }

/** Big-endian bit reader over a growing byte buffer (8 zero bytes of padding after the data). */
class BitIn {
  buf = new Uint8Array(8);
  end = 0;
  pos = 0;
  bit = 0;
  get16(): number {
    const p = this.pos, b = this.buf;
    return ((((b[p]! << 16) | (b[p + 1]! << 8) | b[p + 2]!) >>> (8 - this.bit)) & 0xffff);
  }
  skip(n: number): void { const t = this.bit + n; this.pos += t >> 3; this.bit = t & 7; }
  bits(n: number): number { const v = this.get16() >>> (16 - n); this.skip(n); return v; }
  align(): void { if (this.bit) { this.pos++; this.bit = 0; } }
  byte(): number { return this.bits(8); }
  /** Raw byte for the PPMd range coder (the reader is byte-aligned then). */
  next(): number { return this.buf[this.pos++]!; }
}

function decodeNumber(t: Table, b: BitIn): number {
  const bf = b.get16() & 0xfffe;
  if (bf < t.decodeLen[t.quickBits]!) {
    const code = bf >> (16 - t.quickBits);
    b.skip(t.quickLen[code]!);
    return t.quickNum[code]!;
  }
  let bits = 15;
  for (let i = t.quickBits + 1; i < 15; i++) if (bf < t.decodeLen[i]!) { bits = i; break; }
  b.skip(bits);
  let pos = t.decodePos[bits]! + ((bf - t.decodeLen[bits - 1]!) >> (16 - bits));
  if (pos >= t.size) pos = 0;
  return t.decodeNum[pos]!;
}

/** Bit reader over a filter record (RarVM numbers). */
class MemBits {
  p = 0;
  acc = 0;
  n = 0;
  constructor(readonly u: Uint8Array) {}
  bits(k: number): number {
    let v = 0;
    for (let i = 0; i < k; i++) {
      if (!this.n) { this.acc = this.p < this.u.length ? this.u[this.p++]! : 0; this.n = 8; }
      this.n--;
      v = v * 2 + ((this.acc >> this.n) & 1);
    }
    return v;
  }
  vmNumber(): number {
    switch (this.bits(2)) {
      case 0: return this.bits(4);
      case 1: { const v = this.bits(8); return v >= 16 ? v : (0xffffff00 | (v << 4) | this.bits(4)) >>> 0; }
      case 2: return this.bits(16);
      default: return this.bits(32);
    }
  }
}

export class Rar3Unpacker {
  private win = new Uint8Array(WINDOW);
  private mask = WINDOW - 1;
  /** Absolute position in the window stream (the whole solid run). */
  private pos = 0;
  private written = 0;
  private fileStart = 0;
  private lengths = new Uint8Array(TOTAL);
  private main = new Table(MAIN); private offs = new Table(OFFS); private low = new Table(LOW); private len = new Table(LEN);
  private tablesRead = false;
  private ppmBlock = false;
  private ppm: Ppmd7 | null = null;
  private rc = new RarRangeDecoder();
  private escape = 2;
  private old = [0, 0, 0, 0];
  private lastDist = 0;
  private lastLen = 0;
  private lowDist = 0;
  private lowRepeats = 0;
  private progs: Prog[] = [];
  private lastFilter = 0;
  private filters: Filter[] = [];
  private fileDone = false;
  private b = new BitIn();
  private src: RarSource | null = null;

  constructor(_windowSize: number) {}

  private async fill(): Promise<void> {
    const b = this.b;
    if (!this.src || b.end - b.pos >= MARGIN) return;
    const keep = b.end - b.pos, more = await this.src.read(1 << 20);
    if (!more || !more.length) { this.src = null; return; }
    const nb = new Uint8Array(keep + more.length + 8);
    nb.set(b.buf.subarray(b.pos, b.end)); nb.set(more, keep);
    b.buf = nb; b.end = keep + more.length; b.pos = 0;
    if (b.end < MARGIN) await this.fill();
  }

  private readTables(): void {
    const b = this.b;
    b.align();
    const flags = b.get16() >> 8;
    if (flags & 0x80) {
      b.skip(8);
      this.ppmBlock = true;
      let mem = 0;
      if (flags & 0x20) mem = (b.byte() + 1) << 20;
      if (flags & 0x40) this.escape = b.byte();
      if (flags & 0x20) {
        let order = (flags & 0x1f) + 1;
        if (order > 16) order = 16 + (order - 16) * 3;
        if (order === 1) throw new Error('RAR: неверный блок PPMd');
        this.ppm = new Ppmd7(mem);
        this.rc.init(b);
        this.ppm.init(order);
      } else {
        if (!this.ppm) throw new Error('RAR: блок PPMd без модели');
        this.rc.init(b);
      }
      return;
    }
    this.ppmBlock = false;
    this.lowDist = 0; this.lowRepeats = 0;
    b.skip(1);
    if (!b.bits(1)) this.lengths.fill(0);
    const bl = new Uint8Array(20);
    for (let i = 0; i < 20;) {
      const v = b.bits(4);
      if (v === 15) {
        const z = b.bits(4);
        if (z) { for (let k = 0; k < z + 2 && i < 20; k++) bl[i++] = 0; continue; }
      }
      bl[i++] = v;
    }
    const pre = new Table(20);
    pre.build(bl, 0, 20);
    const L = this.lengths;
    for (let i = 0; i < TOTAL;) {
      const v = decodeNumber(pre, b);
      if (v < 16) { L[i] = (L[i]! + v) & 15; i++; }
      else if (v < 18) {
        if (!i) throw new Error('RAR: неверная таблица');
        const n = v === 16 ? b.bits(3) + 3 : b.bits(7) + 11;
        for (let k = 0; k < n && i < TOTAL; k++, i++) L[i] = L[i - 1]!;
      } else {
        const n = v === 18 ? b.bits(3) + 3 : b.bits(7) + 11;
        for (let k = 0; k < n && i < TOTAL; k++) L[i++] = 0;
      }
    }
    this.main.build(L, 0, MAIN);
    this.offs.build(L, MAIN, OFFS);
    this.low.build(L, MAIN + OFFS, LOW);
    this.len.build(L, MAIN + OFFS + LOW, LEN);
    this.tablesRead = true;
  }

  private literal(c: number): void { this.win[this.pos++ & this.mask] = c; }
  private match(dist: number, len: number): void {
    const w = this.win, m = this.mask;
    let d = this.pos, s = d - dist;
    for (let i = 0; i < len; i++) w[d++ & m] = w[s++ & m]!;
    this.pos = d;
  }

  private addFilter(flags: number, code: Uint8Array): void {
    const r = new MemBits(code);
    let num = this.lastFilter;
    if (flags & 0x80) {
      num = r.vmNumber();
      if (num === 0) { this.progs = []; this.filters = []; } else num--;
      if (num > this.progs.length) throw new Error('RAR: неверный номер фильтра');
      this.lastFilter = num;
    }
    let prog = this.progs[num] ?? null;
    if (prog) prog.usage++;
    let start = r.vmNumber() + this.pos;
    if (flags & 0x40) start += 258;
    const length = flags & 0x20 ? r.vmNumber() : prog ? prog.oldLength : 0;
    const regs = [0, 0, 0, 0x3c000, length, prog ? prog.usage : 0, 0, VM_SIZE];
    if (flags & 0x10) {
      const m = r.bits(7);
      for (let i = 0; i < 7; i++) if (m & (1 << i)) regs[i] = r.vmNumber();
    }
    if (!prog) {
      const n = r.vmNumber();
      if (!n || n > 0x10000) throw new Error('RAR: неверная программа фильтра');
      const bytes = new Uint8Array(n);
      for (let i = 0; i < n; i++) bytes[i] = r.bits(8);
      let x = 0;
      for (let i = 1; i < n; i++) x ^= bytes[i]!;
      if (x !== bytes[0]) throw new Error('RAR: повреждена программа фильтра');
      prog = { fingerprint: n * 2 ** 32 + crc32(bytes), usage: 0, oldLength: 0 };
      this.progs.push(prog);
    }
    prog.oldLength = length;
    if (length > WORK_SIZE) throw new Error('RAR: слишком длинный блок фильтра');
    this.filters.push({ prog, start, length, regs });
  }

  private readFilterLz(): void {
    const b = this.b, flags = b.byte();
    let n = (flags & 7) + 1;
    if (n === 7) n = b.byte() + 7;
    else if (n === 8) n = (b.byte() << 8) | b.byte();
    const code = new Uint8Array(n);
    for (let i = 0; i < n; i++) code[i] = b.byte();
    this.addFilter(flags, code);
  }

  private readFilterPpm(): void {
    const p = this.ppm!, s = () => { const c = p.decodeSymbol(this.rc); if (c < 0) throw new Error('RAR: ошибка PPMd'); return c; };
    const flags = s();
    let n = (flags & 7) + 1;
    if (n === 7) n = s() + 7;
    else if (n === 8) { n = s() << 8; n |= s(); }
    const code = new Uint8Array(n);
    for (let i = 0; i < n; i++) code[i] = s();
    this.addFilter(flags, code);
  }

  /** Decode until `limit` or a pause (end of file data, input margin). */
  private decode(limit: number): void {
    const b = this.b;
    while (this.pos < limit && !this.fileDone) {
      if (this.src && b.end - b.pos < MARGIN) return;
      if (b.pos > b.end + 4) throw new Error('RAR: данные обрываются');
      if (this.ppmBlock) {
        const p = this.ppm!, sym = p.decodeSymbol(this.rc);
        if (sym < 0) throw new Error('RAR: ошибка PPMd');
        if (sym !== this.escape) { this.literal(sym); continue; }
        const code = p.decodeSymbol(this.rc);
        if (code < 0) throw new Error('RAR: ошибка PPMd');
        if (code === 0) { this.readTables(); continue; }
        if (code === 2) { this.fileDone = true; this.tablesRead = false; break; }
        if (code === 3) { this.readFilterPpm(); continue; }
        if (code === 4) {
          let d = 0;
          for (let i = 0; i < 3; i++) { const c = p.decodeSymbol(this.rc); if (c < 0) throw new Error('RAR: ошибка PPMd'); d = (d << 8) | c; }
          const l = p.decodeSymbol(this.rc);
          if (l < 0) throw new Error('RAR: ошибка PPMd');
          this.match(d + 2, l + 32);
          continue;
        }
        if (code === 5) {
          const l = p.decodeSymbol(this.rc);
          if (l < 0) throw new Error('RAR: ошибка PPMd');
          this.match(1, l + 4);
          continue;
        }
        this.literal(sym);
        continue;
      }
      const sym = decodeNumber(this.main, b);
      if (sym < 256) { this.literal(sym); continue; }
      let dist: number, len: number;
      if (sym === 256) {
        if (b.bits(1)) { this.readTables(); continue; }
        // end of file; the next solid file reads new tables if the flag is set
        this.tablesRead = !b.bits(1);
        this.fileDone = true;
        break;
      } else if (sym === 257) { this.readFilterLz(); continue; }
      else if (sym === 258) {
        if (!this.lastLen) continue;
        dist = this.lastDist; len = this.lastLen;
      } else if (sym <= 262) {
        const idx = sym - 259;
        dist = this.old[idx]!;
        const ls = decodeNumber(this.len, b);
        if (ls >= 28) throw new Error('RAR: неверная длина');
        len = LBASE[ls]! + 2;
        if (LBITS[ls]) len += b.bits(LBITS[ls]!);
        for (let i = idx; i > 0; i--) this.old[i] = this.old[i - 1]!;
        this.old[0] = dist;
      } else if (sym <= 270) {
        dist = SBASE[sym - 263]! + 1 + b.bits(SBITS[sym - 263]!);
        len = 2;
        this.old = [dist, this.old[0]!, this.old[1]!, this.old[2]!];
      } else {
        const ls = sym - 271;
        if (ls >= 28) throw new Error('RAR: неверная длина');
        len = LBASE[ls]! + 3;
        if (LBITS[ls]) len += b.bits(LBITS[ls]!);
        const ds = decodeNumber(this.offs, b);
        if (ds >= 60) throw new Error('RAR: неверное расстояние');
        dist = DBASE[ds]! + 1;
        const db = DBITS[ds]!;
        if (db) {
          if (ds > 9) {
            if (db > 4) dist += b.bits(db - 4) << 4;
            if (this.lowRepeats > 0) { this.lowRepeats--; dist += this.lowDist; }
            else {
              const lo = decodeNumber(this.low, b);
              if (lo === 16) { this.lowRepeats = 15; dist += this.lowDist; }
              else { dist += lo; this.lowDist = lo; }
            }
          } else dist += b.bits(db);
        }
        if (dist >= 0x2000) { len++; if (dist >= 0x40000) len++; }
        this.old = [dist, this.old[0]!, this.old[1]!, this.old[2]!];
      }
      this.lastDist = dist; this.lastLen = len;
      this.match(dist, len);
    }
  }

  private bytes(from: number, n: number): Uint8Array {
    const out = new Uint8Array(n), m = this.mask;
    for (let i = 0; i < n; i++) out[i] = this.win[(from + i) & m]!;
    return out;
  }

  private runFilter(f: Filter, data: Uint8Array): Uint8Array {
    const n = f.length, r = f.regs, fp = f.prog.fingerprint;
    if (fp === 0x1d0e06077d) { // DELTA
      const ch = r[0]!, out = new Uint8Array(n);
      if (!ch || ch > 128) throw new Error('RAR: неверный фильтр DELTA');
      let s = 0;
      for (let c = 0; c < ch; c++) { let last = 0; for (let i = c; i < n; i += ch) { last = (last - data[s++]!) & 255; out[i] = last; } }
      return out;
    }
    if (fp === 0x35ad576887 || fp === 0x393cd7e57e) { // E8, E8E9
      const e9 = fp === 0x393cd7e57e, out = data.slice(), size = 0x1000000, base = f.start - this.fileStart;
      for (let i = 0; i <= n - 5; i++) {
        if (out[i] === 0xe8 || (e9 && out[i] === 0xe9)) {
          const cur = (base + i + 1) >>> 0, a = (out[i + 1]! | (out[i + 2]! << 8) | (out[i + 3]! << 16) | (out[i + 4]! << 24)) | 0;
          let v: number | null = null;
          if (a < 0 && cur >= ((~a + 1) >>> 0)) v = a + size;
          else if (a >= 0 && a < size) v = a - cur;
          if (v !== null) { out[i + 1] = v & 255; out[i + 2] = (v >>> 8) & 255; out[i + 3] = (v >>> 16) & 255; out[i + 4] = (v >>> 24) & 255; }
          i += 4;
        }
      }
      return out;
    }
    if (fp === 0x951c2c5dc8) { // RGB
      const stride = r[0]!, off = r[1]!, out = new Uint8Array(n);
      if (stride > n || n < 3 || off > 2) throw new Error('RAR: неверный фильтр RGB');
      let s = 0;
      for (let c = 0; c < 3; c++) {
        let byte = 0;
        for (let j = c; j < n; j += 3) {
          const pi = j - stride;
          if (pi >= 0) {
            const p0 = out[pi]!, p3 = out[pi + 3]!;
            const d1 = Math.abs(p3 - p0), d2 = Math.abs(byte - p0), d3 = Math.abs(p3 - p0 + byte - p0);
            if (d1 > d2 || d1 > d3) byte = d2 <= d3 ? p3 : p0;
          }
          byte = (byte - data[s++]!) & 255;
          out[j] = byte;
        }
      }
      for (let i = off; i < n - 2; i += 3) { out[i] = (out[i]! + out[i + 1]!) & 255; out[i + 2] = (out[i + 2]! + out[i + 1]!) & 255; }
      return out;
    }
    if (fp === 0xd8bc85e701) { // AUDIO
      const ch = r[0]!, out = new Uint8Array(n);
      if (!ch || ch > 128) throw new Error('RAR: неверный фильтр AUDIO');
      let s = 0;
      for (let c = 0; c < ch; c++) {
        const w = [0, 0, 0], d = [0, 0, 0], err = new Int32Array(7);
        let lastDelta = 0, last = 0, count = 0;
        for (let j = c; j < n; j += ch) {
          const delta = (data[s++]! << 24) >> 24;
          d[2] = d[1]!; d[1] = lastDelta - d[0]!; d[0] = lastDelta;
          const pred = ((8 * last + w[0]! * d[0]! + w[1]! * d[1]! + w[2]! * d[2]!) >> 3) & 255;
          const byte = (pred - delta) & 255, pe = delta * 8;
          err[0] += Math.abs(pe);
          err[1] += Math.abs(pe - d[0]!); err[2] += Math.abs(pe + d[0]!);
          err[3] += Math.abs(pe - d[1]!); err[4] += Math.abs(pe + d[1]!);
          err[5] += Math.abs(pe - d[2]!); err[6] += Math.abs(pe + d[2]!);
          lastDelta = (((byte - last) & 255) << 24) >> 24;
          out[j] = last = byte;
          if (!(count++ & 0x1f)) {
            let idx = 0;
            for (let k = 1; k < 7; k++) if (err[k]! < err[idx]!) idx = k;
            err.fill(0);
            const wi = (idx - 1) >> 1;
            if (idx) { if (idx & 1) { if (w[wi]! >= -16) w[wi] = w[wi]! - 1; } else if (w[wi]! < 16) w[wi] = w[wi]! + 1; }
          }
        }
      }
      return out;
    }
    throw new Error('RAR: фильтр с программой RarVM не поддерживается');
  }

  /** Emit what is ready: bytes before the first filter, and finished filter blocks (chained filters on the same block). */
  private flush(emit: (b: Uint8Array) => void): void {
    for (;;) {
      const f = this.filters[0];
      if (f && f.start < this.written) throw new Error('RAR: неверное положение фильтра');
      const end = f ? Math.min(f.start, this.pos) : this.pos;
      if (end > this.written) { emit(this.bytes(this.written, end - this.written)); this.written = end; }
      if (!f || this.pos < f.start + f.length || this.written !== f.start) return;
      let data = this.runFilter(f, this.bytes(f.start, f.length));
      this.filters.shift();
      while (this.filters[0] && this.filters[0].start === f.start && this.filters[0].length === data.length) data = this.runFilter(this.filters.shift()!, data);
      emit(data);
      this.written = f.start + f.length;
    }
  }

  async unpackFile(src: RarSource, size: number, solid: boolean, emit: (b: Uint8Array) => void): Promise<void> {
    if (!solid) {
      this.pos = 0; this.written = 0; this.tablesRead = false; this.ppmBlock = false; this.ppm = null; this.escape = 2;
      this.old = [0, 0, 0, 0]; this.lastDist = 0; this.lastLen = 0; this.lowDist = 0; this.lowRepeats = 0;
      this.lengths.fill(0); this.progs = []; this.lastFilter = 0; this.win.fill(0);
    }
    this.filters = [];
    this.fileStart = this.written = this.pos;
    this.fileDone = false;
    this.b = new BitIn();
    this.src = src;
    await this.fill();
    if (!this.tablesRead || this.ppmBlock) this.readTables();
    const end = this.fileStart + size;
    let emitted = 0;
    const out = (u: Uint8Array) => { emitted += u.length; emit(u); };
    while (!this.fileDone && this.pos < end) {
      await this.fill();
      const lim = Math.min(end, this.written + (WINDOW >> 1));
      const before = this.pos;
      this.decode(lim);
      this.flush(out);
      if (this.pos === before && !this.fileDone && !this.src && this.b.pos >= this.b.end) throw new Error('RAR: данные обрываются');
    }
    this.flush(out);
    if (emitted !== size) throw new Error(`RAR: распаковано ${emitted} из ${size} байт`);
    // a file whose data ends exactly at its size without the end mark: the next solid file starts with its own tables
    if (!this.fileDone) this.tablesRead = this.tablesRead && !this.ppmBlock;
  }
}
