// RAR 5 decompression (the "v50" algorithm of WinRAR 5+): Huffman-coded LZ with a window up to 64 MB and the
// DELTA / E8 / E8E9 / ARM filters. Written after the BSD-licensed reader of libarchive (archive_read_support_format_rar5.c,
// © Grzegorz Antoniak); the code here is our own.
//
// One Rar5Unpacker is used for a whole solid run: the window, Huffman tables and the distance cache carry over from file
// to file; `unpackFile` decodes one file's packed data and hands the output to `emit`.

const NC = 306, DC = 64, LDC = 16, RC = 44, BC = 20, TABLE = NC + DC + RC + LDC;

export class Table {
  decodeLen: Int32Array = new Int32Array(16);
  decodePos: Int32Array = new Int32Array(16);
  decodeNum: Uint16Array;
  quickBits = 0;
  quickLen: Uint8Array;
  quickNum: Uint16Array;
  size = 0;
  constructor(size: number) {
    this.decodeNum = new Uint16Array(size);
    this.quickLen = new Uint8Array(1 << 10);
    this.quickNum = new Uint16Array(1 << 10);
  }
  build(len: Uint8Array, start: number, size: number): void {
    const lc = new Int32Array(16);
    for (let i = 0; i < size; i++) lc[len[start + i]! & 15]++;
    lc[0] = 0;
    let upper = 0;
    for (let i = 1; i < 16; i++) upper = (upper + lc[i]!) << 1;
    if (upper > 65536) throw new Error('RAR5: неверная таблица Хаффмана');
    upper = 0;
    this.decodeNum.fill(0);
    this.size = size;
    this.quickBits = size === NC ? 10 : 7;
    this.decodePos[0] = 0; this.decodeLen[0] = 0;
    for (let i = 1; i < 16; i++) {
      upper += lc[i]!;
      this.decodeLen[i] = upper << (16 - i);
      this.decodePos[i] = this.decodePos[i - 1]! + lc[i - 1]!;
      upper <<= 1;
    }
    const pos = Int32Array.from(this.decodePos);
    for (let i = 0; i < size; i++) {
      const c = len[start + i]! & 15;
      if (c > 0) this.decodeNum[pos[c]!++] = i;
    }
    const q = 1 << this.quickBits;
    let cur = 1;
    for (let code = 0; code < q; code++) {
      const bf = code << (16 - this.quickBits);
      while (cur < 16 && bf >= this.decodeLen[cur]!) cur++;
      this.quickLen[code] = cur;
      const dist = (bf - this.decodeLen[cur - 1]!) >> (16 - cur), p = this.decodePos[cur & 15]! + dist;
      this.quickNum[code] = cur < 16 && p < size ? this.decodeNum[p]! : 0;
    }
  }
}

interface Filter { type: number; start: number; length: number; channels: number }

/** Bit reader over one block (big-endian bit order, as RAR reads it). The buffer has 8 zero bytes of padding. */
class Bits {
  buf = new Uint8Array(8);
  inAddr = 0;
  bitAddr = 0;
  get16(): number {
    const p = this.inAddr, v = (this.buf[p]! << 16) | (this.buf[p + 1]! << 8) | this.buf[p + 2]!;
    return (v >>> (8 - this.bitAddr)) & 0xffff;
  }
  get32(): number {
    const p = this.inAddr;
    let v = ((this.buf[p]! << 24) | (this.buf[p + 1]! << 16) | (this.buf[p + 2]! << 8) | this.buf[p + 3]!) >>> 0;
    v = (v << this.bitAddr) >>> 0;
    v = (v | (this.buf[p + 4]! >>> (8 - this.bitAddr))) >>> 0;
    return v;
  }
  skip(n: number): void { const b = this.bitAddr + n; this.inAddr += b >> 3; this.bitAddr = b & 7; }
  take(n: number): number { const v = this.get16() >>> (16 - n); this.skip(n); return v; }
}

/** Packed data of one file: pulls the next piece (several volumes are simply read one after another). */
export interface RarSource { read(n: number): Promise<Uint8Array | null> }

export class Rar5Unpacker {
  private win: Uint8Array;
  private mask: number;
  private solidOffset = 0;
  private writePtr = 0;
  private lastWrite = 0;
  private filters: Filter[] = [];
  private ld = new Table(NC); private dd = new Table(DC); private ldd = new Table(LDC); private rd = new Table(RC); private bd = new Table(BC);
  private tablesRead = false;
  private dist = [0, 0, 0, 0];
  private lastLen = 0;
  private bits = new Bits();
  private blockSize = 0;
  private blockBitSize = 0;
  private blockDone = true;
  private lastBlock = false;
  // packed input of the current file
  private inBuf = new Uint8Array(0);
  private inPos = 0;
  private src: RarSource | null = null;

  constructor(windowSize: number) {
    this.win = new Uint8Array(windowSize);
    this.mask = windowSize - 1;
  }

  private async need(n: number): Promise<boolean> {
    while (this.inBuf.length - this.inPos < n && this.src) {
      const more = await this.src.read(Math.max(n, 1 << 20));
      if (!more || !more.length) { this.src = null; break; }
      const nb = new Uint8Array(this.inBuf.length - this.inPos + more.length);
      nb.set(this.inBuf.subarray(this.inPos)); nb.set(more, this.inBuf.length - this.inPos);
      this.inBuf = nb; this.inPos = 0;
    }
    return this.inBuf.length - this.inPos >= n;
  }

  private decodeNumber(t: Table): number {
    const bf = this.bits.get16() & 0xfffe;
    if (bf < t.decodeLen[t.quickBits]!) {
      const code = bf >> (16 - t.quickBits);
      this.bits.skip(t.quickLen[code]!);
      return t.quickNum[code]!;
    }
    let bits = 15;
    for (let i = t.quickBits + 1; i < 15; i++) if (bf < t.decodeLen[i]!) { bits = i; break; }
    this.bits.skip(bits);
    let pos = t.decodePos[bits]! + ((bf - t.decodeLen[bits - 1]!) >> (16 - bits));
    if (pos >= t.size) pos = 0;
    return t.decodeNum[pos]!;
  }

  private readTables(): void {
    const b = this.bits, len = new Uint8Array(BC);
    let w = 0, i = b.inAddr, mask = 0xf0, shift = 4;
    const nib = () => { const v = (b.buf[i]! & mask) >> shift; if (mask === 0x0f) i++; mask ^= 0xff; shift ^= 4; return v; };
    while (w < BC) {
      if (i >= this.blockSize) throw new Error('RAR5: таблицы обрезаны');
      let v = nib();
      if (v === 15) {
        v = nib();
        if (v === 0) len[w++] = 15;
        else for (let k = 0; k < v + 2 && w < BC; k++) len[w++] = 0;
      } else len[w++] = v;
    }
    b.inAddr = i; b.bitAddr = shift ^ 4;
    this.bd.build(len, 0, BC);
    const table = new Uint8Array(TABLE);
    for (let k = 0; k < TABLE;) {
      const num = this.decodeNumber(this.bd);
      if (num < 16) table[k++] = num;
      else if (num < 18) {
        let n = b.get16();
        if (num === 16) { n = (n >> 13) + 3; b.skip(3); } else { n = (n >> 9) + 11; b.skip(7); }
        if (k === 0) throw new Error('RAR5: повтор в начале таблицы');
        while (n-- > 0 && k < TABLE) { table[k] = table[k - 1]!; k++; }
      } else {
        let n = b.get16();
        if (num === 18) { n = (n >> 13) + 3; b.skip(3); } else { n = (n >> 9) + 11; b.skip(7); }
        while (n-- > 0 && k < TABLE) table[k++] = 0;
      }
    }
    this.ld.build(table, 0, NC);
    this.dd.build(table, NC, DC);
    this.ldd.build(table, NC + DC, LDC);
    this.rd.build(table, NC + DC + LDC, RC);
    this.tablesRead = true;
  }

  /** Read the next block header and the whole block into the bit reader. */
  private async nextBlock(): Promise<boolean> {
    if (!(await this.need(6)) && this.inBuf.length - this.inPos < 3) return false;
    const p = this.inPos, flags = this.inBuf[p]!, sum = this.inBuf[p + 1]!, bc = (flags >> 3) & 7;
    if (bc > 2) throw new Error('RAR5: неверный заголовок блока');
    let size = this.inBuf[p + 2]!;
    if (bc >= 1) size |= this.inBuf[p + 3]! << 8;
    if (bc >= 2) size |= this.inBuf[p + 4]! << 16;
    if ((0x5a ^ flags ^ (size & 255) ^ ((size >> 8) & 255) ^ ((size >> 16) & 255)) !== sum) throw new Error('RAR5: контрольная сумма блока не сошлась');
    this.inPos += 3 + bc;
    await this.need(size);
    const avail = Math.min(size, this.inBuf.length - this.inPos);
    const buf = new Uint8Array(avail + 8);
    buf.set(this.inBuf.subarray(this.inPos, this.inPos + avail));
    this.inPos += avail;
    this.bits.buf = buf; this.bits.inAddr = 0; this.bits.bitAddr = 0;
    this.blockSize = avail;
    this.blockBitSize = 1 + (flags & 7);
    this.lastBlock = (flags & 0x40) !== 0;
    this.blockDone = false;
    if (flags & 0x80) this.readTables();
    else if (!this.tablesRead) throw new Error('RAR5: блок без таблиц');
    return true;
  }

  private copy(len: number, dist: number, limit: number): void {
    if (this.writePtr + len > limit) throw new Error('RAR5: данных больше заявленного');
    const base = this.solidOffset + this.writePtr, m = this.mask, w = this.win;
    for (let i = 0; i < len; i++) w[(base + i) & m] = w[(base + i - dist) & m]!;
    this.writePtr += len;
  }

  private lengthOf(code: number): number {
    let len = 2, lbits = 0;
    if (code < 8) len += code;
    else { lbits = (code >> 2) - 1; len += (4 | (code & 3)) << lbits; }
    if (lbits > 0) len += this.bits.take(lbits);
    return len;
  }

  private filterData(): number {
    const n = this.bits.take(2) + 1;
    let v = 0;
    for (let i = 0; i < n; i++) { v += (this.bits.get16() >> 8) * 2 ** (8 * i); this.bits.skip(8); }
    return v;
  }

  /** Decode symbols of the current block until it ends or half a window is produced. */
  private decodeBlock(limit: number): void {
    const b = this.bits, half = (this.mask + 1) >> 1, start = this.writePtr;
    while (this.writePtr - start <= half) {
      if (b.inAddr > this.blockSize - 1 || (b.inAddr === this.blockSize - 1 && b.bitAddr >= this.blockBitSize)) { this.blockDone = true; break; }
      const num = this.decodeNumber(this.ld);
      if (num < 256) {
        if (this.writePtr >= limit) throw new Error('RAR5: данных больше заявленного');
        this.win[(this.solidOffset + this.writePtr++) & this.mask] = num;
      } else if (num >= 262) {
        let len = this.lengthOf(num - 262);
        const slot = this.decodeNumber(this.dd);
        let dist = 1, dbits = 0;
        if (slot < 4) dist += slot;
        else { dbits = (slot >> 1) - 1; dist += (2 | (slot & 1)) * 2 ** dbits; }
        if (dbits > 0) {
          if (dbits >= 4) {
            if (dbits > 4) { const add = b.get32(); b.skip(dbits - 4); dist += Math.floor(add / 2 ** (36 - dbits)) * 16; }
            dist += this.decodeNumber(this.ldd);
          } else dist += b.take(dbits);
        }
        if (dist > 0x100) { len++; if (dist > 0x2000) { len++; if (dist > 0x40000) len++; } }
        this.dist = [dist, this.dist[0]!, this.dist[1]!, this.dist[2]!];
        this.lastLen = len;
        this.copy(len, dist, limit);
      } else if (num === 256) {
        const start = this.filterData(), length = this.filterData(), type = b.get16() >> 13;
        b.skip(3);
        if (length < 4 || length > 0x400000) throw new Error('RAR5: неверный фильтр');
        const f: Filter = { type, start: this.writePtr + start, length, channels: 0 };
        if (type === 0) f.channels = b.take(5) + 1;
        this.filters.push(f);
      } else if (num === 257) {
        if (this.lastLen) this.copy(this.lastLen, this.dist[0]!, limit);
      } else {
        const idx = num - 258, dist = this.dist[idx]!;
        for (let i = idx; i > 0; i--) this.dist[i] = this.dist[i - 1]!;
        this.dist[0] = dist;
        const len = this.lengthOf(this.decodeNumber(this.rd));
        this.lastLen = len;
        this.copy(len, dist, limit);
      }
    }
  }

  private windowBytes(from: number, to: number): Uint8Array {
    const out = new Uint8Array(to - from), m = this.mask, base = this.solidOffset;
    for (let i = 0; i < out.length; i++) out[i] = this.win[(base + from + i) & m]!;
    return out;
  }

  private runFilter(f: Filter): Uint8Array {
    const data = this.windowBytes(f.start, f.start + f.length);
    if (f.type === 0) { // DELTA
      const out = new Uint8Array(f.length);
      let src = 0;
      for (let ch = 0; ch < f.channels; ch++) {
        let prev = 0;
        for (let d = ch; d < f.length; d += f.channels) { prev = (prev - data[src++]!) & 255; out[d] = prev; }
      }
      return out;
    }
    const out = data.slice(), rd = (i: number) => (data[i]! | (data[i + 1]! << 8) | (data[i + 2]! << 16) | (data[i + 3]! << 24)) >>> 0;
    const wr = (i: number, v: number) => { out[i] = v & 255; out[i + 1] = (v >>> 8) & 255; out[i + 2] = (v >>> 16) & 255; out[i + 3] = (v >>> 24) & 255; };
    if (f.type === 1 || f.type === 2) { // E8, E8E9
      const fileSize = 0x1000000;
      for (let i = 0; i < f.length - 4;) {
        const b = data[i++]!;
        if (b === 0xe8 || (f.type === 2 && b === 0xe9)) {
          const offset = (i + f.start) % fileSize, addr = rd(i);
          if (addr & 0x80000000) { if ((((addr + offset) >>> 0) & 0x80000000) === 0) wr(i, (addr + fileSize) >>> 0); }
          else if (((addr - fileSize) >>> 0) & 0x80000000) wr(i, (addr - offset) >>> 0);
          i += 4;
        }
      }
      return out;
    }
    if (f.type === 3) { // ARM
      for (let i = 0; i + 3 < f.length; i += 4) {
        if (data[i + 3] === 0xeb) {
          let off = rd(i) & 0x00ffffff;
          off = (off - Math.floor((i + f.start) / 4)) >>> 0;
          wr(i, ((off & 0x00ffffff) | 0xeb000000) >>> 0);
        }
      }
      return out;
    }
    throw new Error(`RAR5: фильтр ${f.type} не поддерживается`);
  }

  /** Hand out everything that is ready: data before the first pending filter, and filters whose data is complete. */
  private flush(emit: (b: Uint8Array) => void): void {
    for (;;) {
      const f = this.filters[0];
      if (f && this.writePtr >= f.start + f.length) {
        if (this.lastWrite < f.start) { emit(this.windowBytes(this.lastWrite, f.start)); this.lastWrite = f.start; }
        emit(this.runFilter(f));
        this.lastWrite = f.start + f.length;
        this.filters.shift();
        continue;
      }
      const end = f ? Math.min(f.start, this.writePtr) : this.writePtr;
      if (end > this.lastWrite) { emit(this.windowBytes(this.lastWrite, end)); this.lastWrite = end; }
      return;
    }
  }

  /** Decode one file. `solid`: keep the window and tables of the previous file. */
  async unpackFile(src: RarSource, size: number, solid: boolean, emit: (b: Uint8Array) => void): Promise<void> {
    if (solid) this.solidOffset += this.writePtr;
    else { this.solidOffset = 0; this.tablesRead = false; this.dist = [0, 0, 0, 0]; this.lastLen = 0; }
    this.writePtr = 0; this.lastWrite = 0; this.filters = [];
    this.src = src; this.inBuf = new Uint8Array(0); this.inPos = 0;
    this.blockDone = true; this.lastBlock = false;
    for (;;) {
      if (this.blockDone) {
        if (this.lastBlock || !(await this.nextBlock())) break;
      }
      this.decodeBlock(size);
      this.flush(emit);
    }
    this.flush(emit);
    if (this.lastWrite !== size) throw new Error(`RAR5: распаковано ${this.lastWrite} из ${size} байт`);
  }
}
