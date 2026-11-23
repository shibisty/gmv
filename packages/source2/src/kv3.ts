// Binary KeyValues3 (Source 2): versions 1–5, LZ4 and Zstandard compression, binary blobs.
// The layout follows ValveResourceFormat (MIT): BinaryKV3.cs.
import { lz4Block } from '@gmvjs/codecs';
import { decompress as zstd } from 'fzstd';

/** KV3 value: objects are plain objects, packed numeric arrays are typed arrays, blobs are Uint8Array. */
export type KV = null | boolean | number | string | Uint8Array | Float32Array | Int32Array | Uint32Array | Int16Array | Uint16Array | Float64Array | KV[] | KVObject;
export interface KVObject { [key: string]: KV }

const enum T {
  NULL = 1, BOOLEAN = 2, INT64 = 3, UINT64 = 4, DOUBLE = 5, STRING = 6, BINARY_BLOB = 7, ARRAY = 8, OBJECT = 9, ARRAY_TYPED = 10,
  INT32 = 11, UINT32 = 12, TRUE = 13, FALSE = 14, INT64_ZERO = 15, INT64_ONE = 16, DOUBLE_ZERO = 17, DOUBLE_ONE = 18, FLOAT = 19,
  INT16 = 20, UINT16 = 21, INT8 = 22, UINT8 = 23, ARRAY_BYTE_LENGTH = 24, ARRAY_AUX = 25, UINT32_ZERO = 26, UINT32_ONE = 27,
}

/** A lane of values of one width: a view and a read position. */
class Lane {
  p = 0;
  constructor(readonly dv: DataView, readonly start: number, readonly end: number) {}
  static empty(): Lane { return new Lane(new DataView(new ArrayBuffer(0)), 0, 0); }
  get(width: number): number { const o = this.start + this.p; this.p += width; if (o + width > this.end) throw new Error('KV3: данные кончились'); return o; }
}
interface Lanes { b1: Lane; b2: Lane; b4: Lane; b8: Lane }

const align = (o: number, a: number) => (o + a - 1) & ~(a - 1);

function decompress(method: number, src: Uint8Array, size: number): Uint8Array {
  if (method === 0) return src.subarray(0, size);
  if (method === 1) {
    const out = new Uint8Array(size);
    const n = lz4Block(src, 0, src.length, out, 0);
    if (n !== size) throw new Error(`KV3: LZ4 дал ${n} байт вместо ${size}`);
    return out;
  }
  if (method === 2) {
    const out = zstd(src);
    if (out.length < size) throw new Error(`KV3: ZSTD дал ${out.length} байт вместо ${size}`);
    return out;
  }
  throw new Error(`KV3: сжатие ${method} не поддерживается`);
}

/** Is this the start of a binary KV3 block. */
export function isKV3(u8: Uint8Array, o = 0): boolean {
  if (o + 4 > u8.length) return false;
  const m = u8[o]! | (u8[o + 1]! << 8) | (u8[o + 2]! << 16) | (u8[o + 3]! << 24);
  return m === 0x03564b56 || ((m & 0xffffff00) === 0x4b563300 && (m & 0xff) >= 1 && (m & 0xff) <= 5);
}

/** Parse a binary KV3 block (DATA, MDAT, PHYS…): u8[o..end). */
export function readKV3(u8: Uint8Array, o = 0, end = u8.length): KV {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const magic = dv.getUint32(o, true);
  if (magic === 0x03564b56) throw new Error('KV3: старый формат VKV3 не поддерживается');
  const version = magic & 0xff;
  if ((magic & 0xffffff00) !== 0x4b563300 || version < 1 || version > 5) throw new Error('KV3: неизвестная сигнатура');
  let p = o + 20; // magic + format GUID
  const r32 = () => { const v = dv.getInt32(p, true); p += 4; return v; }, r16 = () => { const v = dv.getUint16(p, true); p += 2; return v; };
  const method = r32();
  let frameSize = 0, c1 = 0, c2 = 0, c4 = 0, c8 = 0, countTypes = 0, sizeTotal = 0, compTotal = 0, blocks = 0, blobBytes = 0;
  let un1 = 0, cm1 = 0, un2 = 0, cm2 = 0, b2c1 = 0, b2c2 = 0, b2c4 = 0, b2c8 = 0, objCount2 = 0;
  if (version === 1) {
    c1 = r32(); c4 = r32(); c8 = r32(); sizeTotal = r32(); compTotal = end - p;
  } else {
    r16(); frameSize = r16();
    c1 = r32(); c4 = r32(); c8 = r32(); countTypes = r32(); r16(); r16();
    sizeTotal = r32(); compTotal = r32(); blocks = r32(); blobBytes = r32();
  }
  if (version >= 4) { c2 = r32(); r32(); }
  if (version >= 5) {
    un1 = r32(); cm1 = r32(); un2 = r32(); cm2 = r32();
    b2c1 = r32(); b2c2 = r32(); b2c4 = r32(); b2c8 = r32();
    r32(); objCount2 = r32(); r32(); r32();
  } else { un1 = sizeTotal; cm1 = compTotal; }
  // before v5, zstd keeps the buffer and the blobs in one frame
  const zstdTogether = version < 5 && method === 2;
  // uncompressed blocks may leave the compressed sizes at 0
  const len1 = method === 0 ? un1 : cm1;
  const buf1 = decompress(method, u8.subarray(p, p + len1), zstdTogether ? un1 + blobBytes : un1);
  p += len1;
  const v1 = new DataView(buf1.buffer, buf1.byteOffset, buf1.byteLength);

  // buffer 1: lanes, then strings (v5: in the 1-byte lane; before: after the lanes), then types (before v5)
  let off = 0;
  const lanes1: Lanes = { b1: Lane.empty(), b2: Lane.empty(), b4: Lane.empty(), b8: Lane.empty() };
  if (c1 > 0) { lanes1.b1 = new Lane(v1, off, off + c1); off += c1; }
  if (c2 > 0) { off = align(off, 2); lanes1.b2 = new Lane(v1, off, off + c2 * 2); off += c2 * 2; }
  if (c4 > 0) { off = align(off, 4); lanes1.b4 = new Lane(v1, off, off + c4 * 4); off += c4 * 4; }
  if (c8 > 0) { off = align(off, 8); lanes1.b8 = new Lane(v1, off, off + c8 * 8); off += c8 * 8; }
  else if (version < 5) off = align(off, 8);
  const nStrings = v1.getInt32(lanes1.b4.get(4), true);
  const strings: string[] = new Array(nStrings);
  const dec = new TextDecoder();
  const readStrings = (from: number): number => {
    let q = from;
    for (let i = 0; i < nStrings; i++) { let e = q; while (buf1[e]) e++; strings[i] = dec.decode(buf1.subarray(q, e)); q = e + 1; }
    return q;
  };
  let types: Uint8Array, tp = 0, objLens: DataView | null = null, objP = 0;
  let main: Lanes, blobSizes: { dv: DataView; p: number } | null = null;
  if (version >= 5) {
    // strings at the current position of the 1-byte lane
    const sEnd = readStrings(lanes1.b1.start + lanes1.b1.p);
    lanes1.b1.p = sEnd - lanes1.b1.start;
    const len2 = method === 0 ? un2 : cm2;
    const buf2 = decompress(method, u8.subarray(p, p + len2), un2);
    p += len2;
    const v2 = new DataView(buf2.buffer, buf2.byteOffset, buf2.byteLength);
    let o2 = objCount2 * 4;
    objLens = v2;
    main = { b1: Lane.empty(), b2: Lane.empty(), b4: Lane.empty(), b8: Lane.empty() };
    if (b2c1 > 0) { main.b1 = new Lane(v2, o2, o2 + b2c1); o2 += b2c1; }
    if (b2c2 > 0) { o2 = align(o2, 2); main.b2 = new Lane(v2, o2, o2 + b2c2 * 2); o2 += b2c2 * 2; }
    if (b2c4 > 0) { o2 = align(o2, 4); main.b4 = new Lane(v2, o2, o2 + b2c4 * 4); o2 += b2c4 * 4; }
    if (b2c8 > 0) { o2 = align(o2, 8); main.b8 = new Lane(v2, o2, o2 + b2c8 * 8); o2 += b2c8 * 8; }
    types = buf2.subarray(o2, o2 + countTypes);
    o2 += countTypes;
    if (blocks) blobSizes = { dv: v2, p: o2 };
  } else {
    main = lanes1;
    const sStart = off;
    off = readStrings(off);
    const typesLen = version === 1 ? sizeTotal - off - 4 : countTypes - off + sStart;
    types = buf1.subarray(off, off + typesLen);
    off += typesLen;
    if (blocks) blobSizes = { dv: v1, p: off };
  }
  const aux = lanes1;

  // binary blobs
  const blobs: Uint8Array[] = [];
  if (blocks && blobSizes) {
    const lens: number[] = [];
    for (let i = 0; i < blocks; i++) { lens.push(blobSizes.dv.getInt32(blobSizes.p, true)); blobSizes.p += 4; }
    blobSizes.p += 4; // 0xFFEEDD00
    const all = new Uint8Array(blobBytes);
    if (method === 0) all.set(u8.subarray(p, p + blobBytes)), (p += blobBytes);
    else if (method === 1) {
      // LZ4 frames of up to frameSize, chained: decoding into one buffer keeps earlier blobs reachable as history
      let dp = 0, bi = 0, inBlob = 0;
      while (bi < lens.length) {
        if (inBlob >= lens[bi]!) { bi++; inBlob = 0; continue; }
        const cl = blobSizes.dv.getUint16(blobSizes.p, true); blobSizes.p += 2;
        const before = dp;
        dp = lz4Block(u8, p, p + cl, all, dp);
        p += cl;
        inBlob += dp - before;
        void frameSize;
      }
    } else if (method === 2) {
      if (version >= 5) { const n = compTotal - cm1 - cm2; all.set(zstd(u8.subarray(p, p + n)).subarray(0, blobBytes)); p += n; }
      else all.set(buf1.subarray(un1, un1 + blobBytes));
    }
    let q = 0;
    for (const n of lens) { blobs.push(all.subarray(q, q + n)); q += n; }
  }
  let nextBlob = 0;

  const readType = (): [number, number] => {
    let b = types[tp++]!, flag = 0;
    if (version >= 3) {
      if (b & 0x80) flag = types[tp++]!;
      if (b & 0x40) tp++;
      b &= 0x3f;
    } else {
      if (b & 0x80) flag = types[tp++]!;
      b &= 0x7f;
    }
    return [b, flag];
  };
  const str = (id: number) => (id >= 0 && id < strings.length ? strings[id]! : '');
  const packed = (t: number, L: Lanes, n: number): KV | undefined => {
    const take = (lane: Lane, w: number) => { const o = lane.get(w * n); return lane.dv.buffer.slice(lane.dv.byteOffset + o, lane.dv.byteOffset + o + w * n); };
    switch (t) {
      case T.BOOLEAN: return Array.from(new Uint8Array(take(L.b1, 1)), (x) => x !== 0);
      case T.INT8: return Int32Array.from(new Int8Array(take(L.b1, 1)));
      case T.UINT8: return Uint32Array.from(new Uint8Array(take(L.b1, 1)));
      case T.INT16: return new Int16Array(take(L.b2, 2));
      case T.UINT16: return new Uint16Array(take(L.b2, 2));
      case T.INT32: return new Int32Array(take(L.b4, 4));
      case T.UINT32: return new Uint32Array(take(L.b4, 4));
      case T.FLOAT: return new Float32Array(take(L.b4, 4));
      case T.INT64: { const a = new BigInt64Array(take(L.b8, 8)); return Array.from(a, Number); }
      case T.UINT64: { const a = new BigUint64Array(take(L.b8, 8)); return Array.from(a, Number); }
      case T.DOUBLE: return new Float64Array(take(L.b8, 8));
      default: return undefined;
    }
  };
  const value = (t: number, L: Lanes): KV => {
    switch (t) {
      case T.NULL: return null;
      case T.TRUE: return true;
      case T.FALSE: return false;
      case T.INT64_ZERO: case T.DOUBLE_ZERO: case T.UINT32_ZERO: return 0;
      case T.INT64_ONE: case T.DOUBLE_ONE: case T.UINT32_ONE: return 1;
      case T.BOOLEAN: return L.b1.dv.getUint8(L.b1.get(1)) !== 0;
      case T.INT8: return L.b1.dv.getInt8(L.b1.get(1));
      case T.UINT8: return L.b1.dv.getUint8(L.b1.get(1));
      case T.INT16: return L.b2.dv.getInt16(L.b2.get(2), true);
      case T.UINT16: return L.b2.dv.getUint16(L.b2.get(2), true);
      case T.INT32: return L.b4.dv.getInt32(L.b4.get(4), true);
      case T.UINT32: return L.b4.dv.getUint32(L.b4.get(4), true);
      case T.FLOAT: return L.b4.dv.getFloat32(L.b4.get(4), true);
      case T.INT64: return Number(L.b8.dv.getBigInt64(L.b8.get(8), true));
      case T.UINT64: return Number(L.b8.dv.getBigUint64(L.b8.get(8), true));
      case T.DOUBLE: return L.b8.dv.getFloat64(L.b8.get(8), true);
      case T.STRING: return str(main.b4.dv.getInt32(main.b4.get(4), true));
      case T.BINARY_BLOB: {
        if (version < 2) { const n = main.b4.dv.getInt32(main.b4.get(4), true); const o2 = main.b1.get(n); return new Uint8Array(main.b1.dv.buffer, main.b1.dv.byteOffset + o2, n).slice(); }
        return blobs[nextBlob++] ?? new Uint8Array(0);
      }
      case T.ARRAY: {
        const n = main.b4.dv.getInt32(main.b4.get(4), true), out: KV[] = new Array(n);
        for (let i = 0; i < n; i++) { const [st] = readType(); out[i] = value(st, main); }
        return out;
      }
      case T.ARRAY_TYPED: case T.ARRAY_BYTE_LENGTH: case T.ARRAY_AUX: {
        const n = t === T.ARRAY_TYPED ? main.b4.dv.getInt32(main.b4.get(4), true) : main.b1.dv.getUint8(main.b1.get(1));
        const [st] = readType();
        const lane = t === T.ARRAY_AUX ? aux : main;
        const pk = packed(st, lane, n);
        if (pk !== undefined) return pk;
        const out: KV[] = new Array(n);
        for (let i = 0; i < n; i++) out[i] = value(st, lane);
        return out;
      }
      case T.OBJECT: {
        let n: number;
        if (version >= 5) { n = objLens!.getInt32(objP, true); objP += 4; } else n = main.b4.dv.getInt32(main.b4.get(4), true);
        const obj: KVObject = {};
        for (let i = 0; i < n; i++) {
          const [st] = readType();
          const key = str(main.b4.dv.getInt32(main.b4.get(4), true));
          obj[key] = value(st, main);
        }
        return obj;
      }
      default: throw new Error(`KV3: неизвестный тип ${t}`);
    }
  };
  const [rt] = readType();
  return value(rt, main);
}
