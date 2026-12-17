// 7-Zip filters for executable code and tables, as streaming stages: x86 BCJ, BCJ2 (4 input streams), Delta.
// Written after the public-domain 7-Zip / LZMA SDK sources (Bra86.c, Bcj2.c of 9.20, Delta.c).
import type { ByteStream } from './lzma';

const MASK_ALLOWED = [true, true, true, false, true, false, false, false];
const MASK_BIT = [0, 1, 2, 2, 3, 3, 3, 3];
const msb = (b: number) => b === 0 || b === 0xff;

/** x86 BCJ decoding in place; returns the number of bytes done (the rest, up to 4, waits for more data). */
function x86Decode(data: Uint8Array, ip: number, st: { mask: number }): number {
  const size = data.length;
  if (size < 5) return 0;
  ip += 5;
  let pos = 0, prevPos = -1, prevMask = st.mask & 7;
  for (;;) {
    let p = pos;
    const limit = size - 4;
    while (p < limit && (data[p]! & 0xfe) !== 0xe8) p++;
    pos = p;
    if (p >= limit) break;
    const d = pos - prevPos;
    if (d > 3) prevMask = 0;
    else {
      prevMask = (prevMask << (d - 1)) & 7;
      if (prevMask !== 0) {
        const b = data[p + 4 - MASK_BIT[prevMask]!]!;
        if (!MASK_ALLOWED[prevMask] || msb(b)) { prevPos = pos; prevMask = ((prevMask << 1) & 7) | 1; pos++; continue; }
      }
    }
    prevPos = pos;
    if (msb(data[p + 4]!)) {
      let src = (data[p + 1]! | (data[p + 2]! << 8) | (data[p + 3]! << 16) | (data[p + 4]! << 24)) >>> 0, dest = 0;
      for (;;) {
        dest = (src - (ip + pos)) >>> 0;
        if (prevMask === 0) break;
        const index = MASK_BIT[prevMask]! * 8, b = (dest >>> (24 - index)) & 0xff;
        if (!msb(b)) break;
        src = (dest ^ (2 ** (32 - index) - 1)) >>> 0;
      }
      data[p + 4] = ~(((dest >>> 24) & 1) - 1) & 0xff;
      data[p + 3] = (dest >>> 16) & 0xff; data[p + 2] = (dest >>> 8) & 0xff; data[p + 1] = dest & 0xff;
      pos += 5;
    } else { prevMask = ((prevMask << 1) & 7) | 1; pos++; }
  }
  const d = pos - prevPos;
  st.mask = d > 3 ? 0 : (prevMask << (d - 1)) & 7;
  return pos;
}

export function bcjX86Stream(src: ByteStream): ByteStream {
  let carry = new Uint8Array(0), ip = 0, eof = false;
  const st = { mask: 0 };
  return {
    async next() {
      for (;;) {
        if (eof) { if (!carry.length) return null; const c = carry; carry = new Uint8Array(0); return c; }
        const more = await src.next();
        if (!more) { eof = true; continue; }
        const buf = new Uint8Array(carry.length + more.length);
        buf.set(carry); buf.set(more, carry.length);
        const done = x86Decode(buf, ip, st);
        ip += done;
        carry = buf.slice(done);
        if (done) return buf.subarray(0, done);
      }
    },
  };
}

export function deltaStream(src: ByteStream, props: Uint8Array): ByteStream {
  const dist = (props[0] ?? 0) + 1, hist = new Uint8Array(256);
  let hp = 0;
  return {
    async next() {
      const b = await src.next();
      if (!b) return null;
      const out = new Uint8Array(b.length);
      for (let i = 0; i < b.length; i++) {
        const v = (b[i]! + hist[(hp - dist) & 255]!) & 255;
        out[i] = v; hist[hp & 255] = v; hp++;
      }
      return out;
    },
  };
}

/** Pulls bytes from a stream into a buffer. */
class Pull {
  buf = new Uint8Array(0);
  pos = 0;
  eof = false;
  constructor(private src: ByteStream) {}
  get avail(): number { return this.buf.length - this.pos; }
  async need(n: number): Promise<boolean> {
    while (!this.eof && this.avail < n) {
      const more = await this.src.next();
      if (!more) { this.eof = true; break; }
      const nb = new Uint8Array(this.avail + more.length);
      nb.set(this.buf.subarray(this.pos)); nb.set(more, this.avail);
      this.buf = nb; this.pos = 0;
    }
    return this.avail >= n;
  }
}

/** BCJ2 (7-Zip 9.20 format): main stream, CALL targets, JUMP targets (big-endian u32) and a range-coded selector stream. */
export function bcj2Stream(main: ByteStream, call: ByteStream, jump: ByteStream, rc: ByteStream, outSize: number): ByteStream {
  const m = new Pull(main), c = new Pull(call), j = new Pull(jump), r = new Pull(rc);
  const prob = new Uint16Array(258).fill(1024);
  let range = 0xffffffff, code = 0, started = false, out = 0, prev = 0;
  const rcByte = () => r.buf[r.pos++] ?? 0;
  const bit = (i: number): number => {
    const v = prob[i]!, bound = (range >>> 11) * v;
    let s: number;
    if (code < bound) { range = bound; prob[i] = v + ((2048 - v) >>> 5); s = 0; }
    else { range = (range - bound) >>> 0; code = (code - bound) >>> 0; prob[i] = v - (v >>> 5); s = 1; }
    if (range < 0x1000000) { range = (range << 8) >>> 0; code = ((code << 8) | rcByte()) >>> 0; }
    return s;
  };
  return {
    async next() {
      if (out >= outSize) return null;
      if (!started) {
        await r.need(5);
        for (let i = 0; i < 5; i++) code = ((code << 8) | rcByte()) >>> 0;
        started = true;
      }
      await m.need(1 << 16);
      const res = new Uint8Array(Math.min(outSize - out, (1 << 20) + 4));
      let n = 0;
      while (out < outSize && n < 1 << 20) {
        if (!m.avail) { if (!(await m.need(1))) break; }
        const b = m.buf[m.pos++]!;
        res[n++] = b; out++;
        const isJ = (b & 0xfe) === 0xe8 || (prev === 0x0f && (b & 0xf0) === 0x80);
        if (!isJ) { prev = b; continue; }
        if (out >= outSize) break;
        if (r.avail < 8) await r.need(64);
        const idx = b === 0xe8 ? prev : b === 0xe9 ? 256 : 257;
        if (!bit(idx)) { prev = b; continue; }
        const s = b === 0xe8 ? c : j;
        if (!(await s.need(4))) throw new Error('BCJ2: поток адресов кончился');
        const v = ((s.buf[s.pos]! << 24) | (s.buf[s.pos + 1]! << 16) | (s.buf[s.pos + 2]! << 8) | s.buf[s.pos + 3]!) >>> 0;
        s.pos += 4;
        const dest = (v - (out + 4)) >>> 0;
        for (let k = 0; k < 4 && out < outSize; k++) { res[n++] = (dest >>> (8 * k)) & 0xff; out++; }
        prev = (dest >>> 24) & 0xff;
      }
      return n ? res.subarray(0, n) : null;
    },
  };
}
