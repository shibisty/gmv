// meshoptimizer vertex and index buffer decoding (codec versions 0 and 1), as in Source 2 compressed meshes.
// Scalar port after ValveResourceFormat (MIT) / meshoptimizer (MIT, Arseny Kapoulkine).

const BITS_V0 = [0, 2, 4, 8], BITS_V1 = [0, 1, 2, 4, 8];
const REV8 = new Uint8Array(256).map((_, b) => { let r = 0; for (let i = 0; i < 8; i++) if (b & (1 << i)) r |= 0x80 >> i; return r; });

/** Decode one group of 16 bytes at bit width `bits`; returns the new read position. */
function group(src: Uint8Array, p: number, out: Uint8Array, o: number, bits: number): number {
  if (bits === 0) { out.fill(0, o, o + 16); return p; }
  if (bits === 8) { out.set(src.subarray(p, p + 16), o); return p + 16; }
  const perByte = 8 / bits, headBytes = 16 / perByte, mask = (1 << bits) - 1;
  let d = p + headBytes;
  for (let i = 0; i < headBytes; i++) {
    let b = bits === 1 ? REV8[src[p + i]!]! : src[p + i]!;
    for (let k = 0; k < perByte; k++) {
      const enc = (b >> (8 - bits)) & mask;
      b = (b << bits) & 0xff;
      out[o + i * perByte + k] = enc === mask ? src[d++]! : enc;
    }
  }
  return d;
}

function bytes(src: Uint8Array, p: number, out: Uint8Array, o: number, len: number, bits: readonly number[], bo: number): number {
  const groups = len / 16, head = Math.ceil(groups / 4), h = p;
  p += head;
  for (let g = 0; g < groups; g++) {
    const k = (src[h + (g >> 2)]! >> ((g & 3) * 2)) & 3;
    p = group(src, p, out, o + g * 16, bits[bo + k]!);
  }
  return p;
}

/** Decode a meshopt-encoded vertex buffer. */
export function decodeVertexBuffer(count: number, size: number, src: Uint8Array): Uint8Array {
  if ((src[0]! & 0xf0) !== 0xa0) throw new Error('meshopt: неверный заголовок вершин');
  const version = src[0]! & 15;
  if (version > 1) throw new Error('meshopt: версия вершин ' + version);
  const tail = size + (version === 0 ? 0 : size / 4);
  const last = src.slice(src.length - tail, src.length - tail + size);
  const channels = version === 0 ? null : src.subarray(src.length - tail + size, src.length - tail + size + size / 4);
  const blockSize = Math.min((8192 / size) & ~15, 256);
  const out = new Uint8Array(count * size), buf = new Uint8Array(256 * 4);
  let p = 1;
  for (let v0 = 0; v0 < count; v0 += blockSize) {
    const n = Math.min(blockSize, count - v0), nA = (n + 15) & ~15;
    const ctrlSize = version === 0 ? 0 : size / 4, ctrlAt = p;
    p += ctrlSize;
    for (let k = 0; k < size; k += 4) {
      const cb = version === 0 ? 0 : src[ctrlAt + k / 4]!;
      for (let j = 0; j < 4; j++) {
        const c = (cb >> (j * 2)) & 3;
        if (c === 3) { buf.set(src.subarray(p, p + n), j * n); p += n; }
        else if (c === 2) buf.fill(0, j * n, j * n + n);
        else {
          // decode into a temp aligned region then copy (groups write nA bytes)
          const tmp = new Uint8Array(nA);
          p = bytes(src, p, tmp, 0, nA, version === 0 ? BITS_V0 : BITS_V1, version === 0 ? 0 : c);
          buf.set(tmp.subarray(0, n), j * n);
        }
      }
      const ch = version === 0 ? 0 : channels![k / 4]!;
      const w = (ch & 3) === 0 ? 1 : (ch & 3) === 1 ? 2 : 4, rot = (32 - (ch >> 4)) & 31;
      if ((ch & 3) === 3) throw new Error('meshopt: неверный канал');
      for (let kk = 0; kk < 4; kk += w) {
        let pv = 0;
        for (let j = 0; j < w; j++) pv |= last[k + kk + j]! << (8 * j);
        pv >>>= 0;
        const base = kk * n;
        for (let i = 0; i < n; i++) {
          let v = 0;
          for (let j = 0; j < w; j++) v |= buf[base + i + n * j]! << (8 * j);
          v >>>= 0;
          if (w === 1) v = ((((-(v & 1)) ^ (v >> 1)) & 0xff) + pv) & 0xff;
          else if (w === 2) v = ((((-(v & 1)) ^ (v >> 1)) & 0xffff) + pv) & 0xffff;
          else v = (((v << rot) | (rot ? v >>> (32 - rot) : 0)) ^ pv) >>> 0;
          const o = (v0 + i) * size + k + kk;
          for (let j = 0; j < w; j++) out[o + j] = (v >>> (8 * j)) & 0xff;
          pv = v;
        }
      }
      for (let j = 0; j < 4; j++) last[k + j] = out[(v0 + n - 1) * size + k + j]!;
    }
  }
  return out;
}

/** Decode a meshopt-encoded triangle index buffer. */
export function decodeIndexBuffer(count: number, size: 2 | 4, src: Uint8Array): Uint16Array | Uint32Array {
  if ((src[0]! & 0xf0) !== 0xe0) throw new Error('meshopt: неверный заголовок индексов');
  const version = src[0]! & 15, fecmax = version >= 1 ? 13 : 15;
  const out = size === 2 ? new Uint16Array(count) : new Uint32Array(count);
  const edgeA = new Uint32Array(16), edgeB = new Uint32Array(16), vf = new Uint32Array(16);
  let eo = 0, vo = 0, next = 0, last = 0, w = 0;
  const codeStart = 1, dataStart = 1 + count / 3;
  let dp = dataStart;
  const aux = src.length - 16;
  const pushE = (a: number, b: number) => { edgeA[eo] = a; edgeB[eo] = b; eo = (eo + 1) & 15; };
  const pushV = (v: number, cond = true) => { vf[vo] = v; vo = (vo + (cond ? 1 : 0)) & 15; };
  const vbyte = () => {
    let lead = src[dp++]!;
    if (lead < 128) return lead;
    let r = lead & 127, s = 7;
    for (let i = 0; i < 4; i++) { const g = src[dp++]!; r |= (g & 127) << s; s += 7; if (g < 128) break; }
    return r >>> 0;
  };
  const idx = (l: number) => { const v = vbyte(); return (l + ((v >>> 1) ^ -(v & 1))) >>> 0; };
  for (let t = 0; t < count / 3; t++) {
    const code = src[codeStart + t]!;
    let a: number, b: number, c: number;
    if (code < 0xf0) {
      const fe = code >> 4, e = (eo - 1 - fe) & 15;
      a = edgeA[e]!; b = edgeB[e]!;
      const fec = code & 15;
      if (fec < fecmax) {
        c = fec === 0 ? next : vf[(vo - 1 - fec) & 15]!;
        if (fec === 0) next++;
        pushV(c, fec === 0);
      } else {
        c = last = fec !== 15 ? (last + (fec * 2 - 27)) >>> 0 : idx(last);
        pushV(c);
      }
      pushE(c, b); pushE(a, c);
    } else if (code < 0xfe) {
      const ca = src[aux + (code & 15)]!, feb = ca >> 4, fec = ca & 15;
      a = next++;
      b = feb === 0 ? next : vf[(vo - feb) & 15]!;
      if (feb === 0) next++;
      c = fec === 0 ? next : vf[(vo - fec) & 15]!;
      if (fec === 0) next++;
      pushV(a); pushV(b, feb === 0); pushV(c, fec === 0);
      pushE(b, a); pushE(c, b); pushE(a, c);
    } else {
      const ca = src[dp++]!, fea = code === 0xfe ? 0 : 15, feb = ca >> 4, fec = ca & 15;
      if (ca === 0) next = 0;
      a = fea === 0 ? next++ : 0;
      b = feb === 0 ? next++ : vf[(vo - feb) & 15]!;
      c = fec === 0 ? next++ : vf[(vo - fec) & 15]!;
      if (fea === 15) last = a = idx(last);
      if (feb === 15) last = b = idx(last);
      if (fec === 15) last = c = idx(last);
      pushV(a); pushV(b, feb === 0 || feb === 15); pushV(c, fec === 0 || fec === 15);
      pushE(b, a); pushE(c, b); pushE(a, c);
    }
    out[w++] = a; out[w++] = b; out[w++] = c;
  }
  if (dp !== aux) throw new Error('meshopt: повреждённые индексы');
  return out;
}
