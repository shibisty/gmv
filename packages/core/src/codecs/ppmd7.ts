// PPMd var.H model (PPMd7) with the range decoder of RAR 2.9/3.x. A port of Ppmd7.c by Igor Pavlov (public domain, as
// shipped in libarchive), after PPMd var.H by Dmitry Shkarin (public domain). The model memory is one byte heap; "pointers"
// are offsets into it, as in the 32-bit-reference build of the original.

const MAX_O = 64, UNIT = 12, MAX_FREQ = 124, INT_BITS = 7, PERIOD_BITS = 7, BIN_SCALE = 1 << (INT_BITS + PERIOD_BITS);
const N_INDEXES = 4 + 4 + 4 + 26;
const INIT_BIN_ESC = [0x3cdd, 0x1f3f, 0x59bf, 0x48f3, 0x64a1, 0x5abc, 0x6632, 0x6051];
const EXP_ESCAPE = [25, 14, 9, 7, 5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2];

const I2U = new Uint8Array(N_INDEXES), U2I = new Uint8Array(128), NS2BS = new Uint8Array(256), NS2I = new Uint8Array(256), HB2F = new Uint8Array(256);
{
  for (let i = 0, k = 0; i < N_INDEXES; i++) {
    let step = i >= 12 ? 4 : (i >> 2) + 1;
    do U2I[k++] = i; while (--step);
    I2U[i] = k;
  }
  NS2BS[0] = 0; NS2BS[1] = 2; NS2BS.fill(4, 2, 11); NS2BS.fill(6, 11);
  let i = 0;
  for (; i < 3; i++) NS2I[i] = i;
  for (let m = i, k = 1; i < 256; i++) { NS2I[i] = m; if (--k === 0) k = ++m - 2; }
  HB2F.fill(8, 0x40);
}

interface See { summ: number; shift: number; count: number }

/** Byte source of the range coder. */
export interface ByteIn { next(): number }

/** Range decoder of RAR 3 PPMd blocks (carry-less, Subbotin). */
export class RarRangeDecoder {
  range = 0; code = 0; low = 0;
  private src: ByteIn | null = null;
  init(src: ByteIn): void {
    this.src = src; this.low = 0; this.range = 0xffffffff; this.code = 0;
    for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | src.next()) >>> 0;
  }
  threshold(total: number): number { this.range = Math.floor(this.range / total); return Math.floor(((this.code - this.low) >>> 0) / this.range); }
  decode(start: number, size: number): void {
    this.low = (this.low + start * this.range) >>> 0;
    this.range = (this.range * size) >>> 0;
    for (;;) {
      if (((this.low ^ ((this.low + this.range) >>> 0)) >>> 0) >= 1 << 24) {
        if (this.range >= 0x8000) break;
        this.range = ((-this.low) >>> 0) & 0x7fff;
      }
      this.code = ((this.code << 8) | this.src!.next()) >>> 0;
      this.range = (this.range << 8) >>> 0;
      this.low = (this.low << 8) >>> 0;
    }
  }
  bit(size0: number): number {
    if (this.threshold(BIN_SCALE) < size0) { this.decode(0, size0); return 0; }
    this.decode(size0, BIN_SCALE - size0);
    return 1;
  }
}

export class Ppmd7 {
  private h: Uint8Array;
  private size: number;
  private align: number;
  private minCtx = 0; private maxCtx = 0; private found = 0;
  private orderFall = 0; private initEsc = 0; private prevSuccess = 0; private maxOrder = 0; private hiBits = 0;
  private runLength = 0; private initRL = 0;
  private glueCount = 0;
  private text = 0; private loUnit = 0; private hiUnit = 0; private unitsStart = 0;
  private freeList = new Uint32Array(N_INDEXES);
  private see: See[][] = [];
  private dummySee: See = { summ: 0, shift: PERIOD_BITS, count: 64 };
  private binSumm = new Uint16Array(128 * 64);
  private mask = new Int8Array(256);
  private tmp = new Uint8Array(6);

  constructor(size: number) {
    if (size < UNIT || size > 0x7ffffff0) throw new Error('PPMd: неверный размер памяти');
    this.size = size;
    this.align = 4 - (size & 3);
    this.h = new Uint8Array(this.align + size + UNIT);
    for (let i = 0; i < 25; i++) { const row: See[] = []; for (let k = 0; k < 16; k++) row.push({ summ: 0, shift: 0, count: 0 }); this.see.push(row); }
  }

  // --- heap access ---
  private u16(o: number): number { return this.h[o]! | (this.h[o + 1]! << 8); }
  private w16(o: number, v: number): void { this.h[o] = v & 255; this.h[o + 1] = (v >>> 8) & 255; }
  private u32(o: number): number { const h = this.h; return (h[o]! | (h[o + 1]! << 8) | (h[o + 2]! << 16) | (h[o + 3]! << 24)) >>> 0; }
  private w32(o: number, v: number): void { const h = this.h; h[o] = v & 255; h[o + 1] = (v >>> 8) & 255; h[o + 2] = (v >>> 16) & 255; h[o + 3] = (v >>> 24) & 255; }
  // context: NumStats @0, SummFreq @2, Stats @4, Suffix @8; its one state lives at @2
  private ns(c: number): number { return this.u16(c); }
  private sf(c: number): number { return this.u16(c + 2); }
  private stats(c: number): number { return this.u32(c + 4); }
  private suffix(c: number): number { return this.u32(c + 8); }
  // state: Symbol @0, Freq @1, Successor @2 (u16 low, u16 high)
  private sym(s: number): number { return this.h[s]!; }
  private freq(s: number): number { return this.h[s + 1]!; }
  private succ(s: number): number { return this.u32(s + 2); }
  private setSucc(s: number, v: number): void { this.w32(s + 2, v); }

  private insertNode(node: number, indx: number): void { this.w32(node, this.freeList[indx]!); this.freeList[indx] = node; }
  private removeNode(indx: number): number { const n = this.freeList[indx]!; this.freeList[indx] = this.u32(n); return n; }
  private splitBlock(ptr: number, oldIndx: number, newIndx: number): void {
    const nu = I2U[oldIndx]! - I2U[newIndx]!;
    ptr += I2U[newIndx]! * UNIT;
    let i = U2I[nu - 1]!;
    if (I2U[i] !== nu) { const k = I2U[--i]!; this.insertNode(ptr + k * UNIT, nu - k - 1); }
    this.insertNode(ptr, i);
  }

  private glueFreeBlocks(): void {
    const head = this.align + this.size;
    let n = head;
    this.glueCount = 255;
    for (let i = 0; i < N_INDEXES; i++) {
      const nu = I2U[i]!;
      let next = this.freeList[i]!;
      this.freeList[i] = 0;
      while (next !== 0) {
        const node = next;
        this.w32(node + 4, n); // Next
        this.w32(n + 8, next); // Prev
        n = next;
        next = this.u32(node);
        this.w16(node, 0); this.w16(node + 2, nu);
      }
    }
    this.w16(head, 1);
    this.w32(head + 4, n);
    this.w32(n + 8, head);
    if (this.loUnit !== this.hiUnit) this.w16(this.loUnit, 1);
    while (n !== head) {
      const node = n;
      let nu = this.u16(node + 2);
      for (;;) {
        const node2 = node + nu * UNIT;
        nu += this.u16(node2 + 2);
        if (this.u16(node2) !== 0 || nu >= 0x10000) break;
        const prev = this.u32(node2 + 8), nxt = this.u32(node2 + 4);
        this.w32(prev + 4, nxt);
        this.w32(nxt + 8, prev);
        this.w16(node + 2, nu);
      }
      n = this.u32(node + 4);
    }
    for (n = this.u32(head + 4); n !== head;) {
      let node = n;
      const next = this.u32(node + 4);
      let nu = this.u16(node + 2);
      for (; nu > 128; nu -= 128, node += 128 * UNIT) this.insertNode(node, N_INDEXES - 1);
      let i = U2I[nu - 1]!;
      if (I2U[i] !== nu) { const k = I2U[--i]!; this.insertNode(node + k * UNIT, nu - k - 1); }
      this.insertNode(node, i);
      n = next;
    }
  }

  private allocUnitsRare(indx: number): number {
    if (this.glueCount === 0) {
      this.glueFreeBlocks();
      if (this.freeList[indx] !== 0) return this.removeNode(indx);
    }
    let i = indx;
    do {
      if (++i === N_INDEXES) {
        const bytes = I2U[indx]! * UNIT;
        this.glueCount--;
        return this.unitsStart - this.text > bytes ? (this.unitsStart -= bytes) : 0;
      }
    } while (this.freeList[i] === 0);
    const r = this.removeNode(i);
    this.splitBlock(r, i, indx);
    return r;
  }

  private allocUnits(indx: number): number {
    if (this.freeList[indx] !== 0) return this.removeNode(indx);
    const bytes = I2U[indx]! * UNIT;
    if (bytes <= this.hiUnit - this.loUnit) { const r = this.loUnit; this.loUnit += bytes; return r; }
    return this.allocUnitsRare(indx);
  }

  private shrinkUnits(old: number, oldNU: number, newNU: number): number {
    const i0 = U2I[oldNU - 1]!, i1 = U2I[newNU - 1]!;
    if (i0 === i1) return old;
    if (this.freeList[i1] !== 0) {
      const p = this.removeNode(i1);
      this.h.copyWithin(p, old, old + newNU * UNIT);
      this.insertNode(old, i0);
      return p;
    }
    this.splitBlock(old, i0, i1);
    return old;
  }

  private restartModel(): void {
    this.freeList.fill(0);
    this.text = this.align;
    this.hiUnit = this.text + this.size;
    this.loUnit = this.unitsStart = this.hiUnit - Math.floor(this.size / 8 / UNIT) * 7 * UNIT;
    this.glueCount = 0;
    this.orderFall = this.maxOrder;
    this.runLength = this.initRL = -(this.maxOrder < 12 ? this.maxOrder : 12) - 1;
    this.prevSuccess = 0;
    this.hiUnit -= UNIT;
    this.minCtx = this.maxCtx = this.hiUnit;
    this.w32(this.minCtx + 8, 0);
    this.w16(this.minCtx, 256);
    this.w16(this.minCtx + 2, 257);
    this.found = this.loUnit;
    this.w32(this.minCtx + 4, this.loUnit);
    this.loUnit += (256 / 2) * UNIT;
    for (let i = 0; i < 256; i++) { const s = this.found + i * 6; this.h[s] = i; this.h[s + 1] = 1; this.setSucc(s, 0); }
    for (let i = 0; i < 128; i++)
      for (let k = 0; k < 8; k++) {
        const v = BIN_SCALE - Math.floor(INIT_BIN_ESC[k]! / (i + 2));
        for (let m = 0; m < 64; m += 8) this.binSumm[i * 64 + k + m] = v;
      }
    for (let i = 0; i < 25; i++) for (let k = 0; k < 16; k++) { const s = this.see[i]![k]!; s.shift = PERIOD_BITS - 4; s.summ = (5 * i + 10) << s.shift; s.count = 4; }
  }

  init(maxOrder: number): void {
    this.maxOrder = maxOrder;
    this.restartModel();
    this.dummySee = { summ: 0, shift: PERIOD_BITS, count: 64 };
  }

  private createSuccessors(skip: boolean): number {
    let c = this.minCtx;
    const upBranch = this.succ(this.found), fsym = this.sym(this.found);
    const ps: number[] = [];
    if (!skip) ps.push(this.found);
    while (this.suffix(c)) {
      c = this.suffix(c);
      let s: number;
      if (this.ns(c) !== 1) { for (s = this.stats(c); this.sym(s) !== fsym; s += 6); }
      else s = c + 2;
      const successor = this.succ(s);
      if (successor !== upBranch) {
        c = successor;
        if (ps.length === 0) return c;
        break;
      }
      ps.push(s);
    }
    const upSym = this.h[upBranch]!, upSucc = upBranch + 1;
    let upFreq: number;
    if (this.ns(c) === 1) upFreq = this.freq(c + 2);
    else {
      let s: number;
      for (s = this.stats(c); this.sym(s) !== upSym; s += 6);
      const cf = this.freq(s) - 1, s0 = this.sf(c) - this.ns(c) - cf;
      upFreq = 1 + (2 * cf <= s0 ? (5 * cf > s0 ? 1 : 0) : Math.floor((2 * cf + 3 * s0 - 1) / (2 * s0)));
    }
    while (ps.length) {
      let c1: number;
      if (this.hiUnit !== this.loUnit) c1 = this.hiUnit -= UNIT;
      else if (this.freeList[0] !== 0) c1 = this.removeNode(0);
      else { c1 = this.allocUnitsRare(0); if (!c1) return 0; }
      this.w16(c1, 1);
      this.h[c1 + 2] = upSym; this.h[c1 + 3] = upFreq; this.setSucc(c1 + 2, upSucc);
      this.w32(c1 + 8, c);
      this.setSucc(ps.pop()!, c1);
      c = c1;
    }
    return c;
  }

  private swap(a: number, b: number): void {
    const t = this.tmp, h = this.h;
    t.set(h.subarray(a, a + 6)); h.copyWithin(a, b, b + 6); h.set(t, b);
  }

  private updateModel(): void {
    const fs = this.found, fsym = this.sym(fs), ffreq = this.freq(fs);
    let fSucc = this.succ(fs);
    if (ffreq < MAX_FREQ / 4 && this.suffix(this.minCtx) !== 0) {
      const c = this.suffix(this.minCtx);
      if (this.ns(c) === 1) { const s = c + 2; if (this.freq(s) < 32) this.h[s + 1]++; }
      else {
        let s = this.stats(c);
        if (this.sym(s) !== fsym) {
          do s += 6; while (this.sym(s) !== fsym);
          if (this.freq(s) >= this.freq(s - 6)) { this.swap(s, s - 6); s -= 6; }
        }
        if (this.freq(s) < MAX_FREQ - 9) { this.h[s + 1] += 2; this.w16(c + 2, this.sf(c) + 2); }
      }
    }
    if (this.orderFall === 0) {
      this.minCtx = this.maxCtx = this.createSuccessors(true);
      if (this.minCtx === 0) { this.restartModel(); return; }
      this.setSucc(this.found, this.minCtx);
      return;
    }
    this.h[this.text++] = fsym;
    let successor = this.text;
    if (this.text >= this.unitsStart) { this.restartModel(); return; }
    if (fSucc) {
      if (fSucc <= successor) {
        const cs = this.createSuccessors(false);
        if (cs === 0) { this.restartModel(); return; }
        fSucc = cs;
      }
      if (--this.orderFall === 0) {
        successor = fSucc;
        if (this.maxCtx !== this.minCtx) this.text--;
      }
    } else {
      this.setSucc(this.found, successor);
      fSucc = this.minCtx;
    }
    const ns = this.ns(this.minCtx), s0 = this.sf(this.minCtx) - ns - (this.freq(this.found) - 1);
    for (let c = this.maxCtx; c !== this.minCtx; c = this.suffix(c)) {
      const ns1 = this.ns(c);
      if (ns1 !== 1) {
        if ((ns1 & 1) === 0) {
          const oldNU = ns1 >> 1, i = U2I[oldNU - 1]!;
          if (i !== U2I[oldNU]!) {
            const ptr = this.allocUnits(i + 1);
            if (!ptr) { this.restartModel(); return; }
            const old = this.stats(c);
            this.h.copyWithin(ptr, old, old + oldNU * UNIT);
            this.insertNode(old, i);
            this.w32(c + 4, ptr);
          }
        }
        const sfc = this.sf(c);
        this.w16(c + 2, sfc + (2 * ns1 < ns ? 1 : 0) + 2 * ((4 * ns1 <= ns ? 1 : 0) & (sfc <= 8 * ns1 ? 1 : 0)));
      } else {
        const s = this.allocUnits(0);
        if (!s) { this.restartModel(); return; }
        this.h.copyWithin(s, c + 2, c + 8);
        this.w32(c + 4, s);
        const f = this.freq(s);
        this.h[s + 1] = f < MAX_FREQ / 4 - 1 ? f << 1 : MAX_FREQ - 4;
        this.w16(c + 2, this.freq(s) + this.initEsc + (ns > 3 ? 1 : 0));
      }
      let cf = 2 * this.freq(this.found) * (this.sf(c) + 6);
      const sf = s0 + this.sf(c);
      if (cf < 6 * sf) { cf = 1 + (cf > sf ? 1 : 0) + (cf >= 4 * sf ? 1 : 0); this.w16(c + 2, this.sf(c) + 3); }
      else { cf = 4 + (cf >= 9 * sf ? 1 : 0) + (cf >= 12 * sf ? 1 : 0) + (cf >= 15 * sf ? 1 : 0); this.w16(c + 2, this.sf(c) + cf); }
      const s = this.stats(c) + ns1 * 6;
      this.setSucc(s, successor);
      this.h[s] = fsym; this.h[s + 1] = cf;
      this.w16(c, ns1 + 1);
    }
    this.maxCtx = this.minCtx = fSucc;
  }

  private rescale(): void {
    const mc = this.minCtx, stats = this.stats(mc), h = this.h, t = this.tmp;
    let s = this.found;
    t.set(h.subarray(s, s + 6));
    h.copyWithin(stats + 6, stats, s);
    h.set(t, stats);
    s = stats;
    let escFreq = this.sf(mc) - this.freq(s);
    h[s + 1] += 4;
    const adder = this.orderFall !== 0 ? 1 : 0;
    h[s + 1] = (this.freq(s) + adder) >> 1;
    let sumFreq = this.freq(s);
    let i = this.ns(mc) - 1;
    do {
      s += 6;
      escFreq -= this.freq(s);
      h[s + 1] = (this.freq(s) + adder) >> 1;
      sumFreq += this.freq(s);
      if (this.freq(s) > this.freq(s - 6)) {
        let s1 = s;
        t.set(h.subarray(s1, s1 + 6));
        const tf = t[1]!;
        do { h.copyWithin(s1, s1 - 6, s1); s1 -= 6; } while (s1 !== stats && tf > this.freq(s1 - 6));
        h.set(t, s1);
      }
    } while (--i);
    if (this.freq(s) === 0) {
      const numStats = this.ns(mc);
      do { i++; s -= 6; } while (this.freq(s) === 0);
      escFreq += i;
      this.w16(mc, numStats - i);
      if (this.ns(mc) === 1) {
        t.set(h.subarray(stats, stats + 6));
        do { t[1] = t[1]! - (t[1]! >> 1); escFreq >>= 1; } while (escFreq > 1);
        this.insertNode(stats, U2I[((numStats + 1) >> 1) - 1]!);
        this.found = mc + 2;
        h.set(t, mc + 2);
        return;
      }
      const n0 = (numStats + 1) >> 1, n1 = (this.ns(mc) + 1) >> 1;
      if (n0 !== n1) this.w32(mc + 4, this.shrinkUnits(stats, n0, n1));
    }
    this.w16(mc + 2, sumFreq + escFreq - (escFreq >> 1));
    this.found = this.stats(mc);
  }

  private makeEscFreq(numMasked: number): [See, number] {
    const mc = this.minCtx, ns = this.ns(mc), nonMasked = ns - numMasked;
    if (ns !== 256) {
      const see = this.see[NS2I[nonMasked - 1]!]![
        (nonMasked < this.ns(this.suffix(mc)) - ns ? 1 : 0) + 2 * (this.sf(mc) < 11 * ns ? 1 : 0) + 4 * (numMasked > nonMasked ? 1 : 0) + this.hiBits
      ]!;
      const r = see.summ >> see.shift;
      see.summ = (see.summ - r) & 0xffff;
      return [see, r + (r === 0 ? 1 : 0)];
    }
    return [this.dummySee, 1];
  }

  private nextContext(): void {
    const c = this.succ(this.found);
    if (this.orderFall === 0 && c > this.text) this.minCtx = this.maxCtx = c;
    else this.updateModel();
  }
  private update1(): void {
    let s = this.found;
    this.h[s + 1] += 4;
    this.w16(this.minCtx + 2, this.sf(this.minCtx) + 4);
    if (this.freq(s) > this.freq(s - 6)) {
      this.swap(s, s - 6);
      this.found = s -= 6;
      if (this.freq(s) > MAX_FREQ) this.rescale();
    }
    this.nextContext();
  }
  private update1_0(): void {
    this.prevSuccess = 2 * this.freq(this.found) > this.sf(this.minCtx) ? 1 : 0;
    this.runLength += this.prevSuccess;
    this.w16(this.minCtx + 2, this.sf(this.minCtx) + 4);
    this.h[this.found + 1] += 4;
    if (this.freq(this.found) > MAX_FREQ) this.rescale();
    this.nextContext();
  }
  private updateBin(): void {
    const f = this.freq(this.found);
    this.h[this.found + 1] = f + (f < 128 ? 1 : 0);
    this.prevSuccess = 1;
    this.runLength++;
    this.nextContext();
  }
  private update2(): void {
    this.w16(this.minCtx + 2, this.sf(this.minCtx) + 4);
    this.h[this.found + 1] += 4;
    if (this.freq(this.found) > MAX_FREQ) this.rescale();
    this.runLength = this.initRL;
    this.updateModel();
  }

  /** Next symbol, or -1 at the end of data, -2 on corrupted data. */
  decodeSymbol(rc: RarRangeDecoder): number {
    const mask = this.mask;
    let mc = this.minCtx;
    if (this.ns(mc) !== 1) {
      let s = this.stats(mc);
      const count = rc.threshold(this.sf(mc));
      let hiCnt = this.freq(s);
      if (count < hiCnt) {
        rc.decode(0, hiCnt);
        this.found = s;
        const sym = this.sym(s);
        this.update1_0();
        return sym;
      }
      this.prevSuccess = 0;
      let i = this.ns(mc) - 1;
      do {
        s += 6;
        if ((hiCnt += this.freq(s)) > count) {
          rc.decode(hiCnt - this.freq(s), this.freq(s));
          this.found = s;
          const sym = this.sym(s);
          this.update1();
          return sym;
        }
      } while (--i);
      if (count >= this.sf(mc)) return -2;
      this.hiBits = HB2F[this.sym(this.found)]!;
      rc.decode(hiCnt, this.sf(mc) - hiCnt);
      mask.fill(-1);
      mask[this.sym(s)] = 0;
      i = this.ns(mc) - 1;
      do { s -= 6; mask[this.sym(s)] = 0; } while (--i);
    } else {
      const one = mc + 2;
      this.hiBits = HB2F[this.sym(this.found)]!;
      const idx = (this.freq(one) - 1) * 64 + this.prevSuccess + NS2BS[this.ns(this.suffix(mc)) - 1]! + this.hiBits + 2 * HB2F[this.sym(one)]! + ((this.runLength >> 26) & 0x20);
      const prob = this.binSumm[idx]!;
      if (rc.bit(prob) === 0) {
        this.binSumm[idx] = prob + (1 << INT_BITS) - ((prob + (1 << (PERIOD_BITS - 2))) >> PERIOD_BITS);
        this.found = one;
        const sym = this.sym(one);
        this.updateBin();
        return sym;
      }
      const np = prob - ((prob + (1 << (PERIOD_BITS - 2))) >> PERIOD_BITS);
      this.binSumm[idx] = np;
      this.initEsc = EXP_ESCAPE[np >> 10]!;
      mask.fill(-1);
      mask[this.sym(one)] = 0;
      this.prevSuccess = 0;
    }
    const ps: number[] = new Array(256);
    for (;;) {
      const numMasked = this.ns(this.minCtx);
      do {
        this.orderFall++;
        mc = this.suffix(this.minCtx);
        if (!mc) return -1;
        this.minCtx = mc;
      } while (this.ns(mc) === numMasked);
      let hiCnt = 0, s = this.stats(mc), i = 0;
      const num = this.ns(mc) - numMasked;
      do {
        const k = mask[this.sym(s)]!;
        hiCnt += this.freq(s) & k;
        ps[i] = s;
        s += 6;
        i -= k;
      } while (i !== num);
      const [see, esc] = this.makeEscFreq(numMasked);
      const freqSum = esc + hiCnt;
      const count = rc.threshold(freqSum);
      if (count < hiCnt) {
        let k = 0;
        for (hiCnt = 0; (hiCnt += this.freq(ps[k]!)) <= count; k++);
        s = ps[k]!;
        rc.decode(hiCnt - this.freq(s), this.freq(s));
        if (see.shift < PERIOD_BITS && --see.count === 0) { see.summ = (see.summ << 1) & 0xffff; see.count = 3 << see.shift++; }
        this.found = s;
        const sym = this.sym(s);
        this.update2();
        return sym;
      }
      if (count >= freqSum) return -2;
      rc.decode(hiCnt, freqSum - hiCnt);
      see.summ = (see.summ + freqSum) & 0xffff;
      do mask[this.sym(ps[--i]!)] = 0; while (i !== 0);
    }
  }
}
