// BLAKE3 (one-shot hash), after the specification and reference implementation (CC0 / Apache-2.0). Used to check
// IoStore chunks: FIoHash is the first 20 bytes of BLAKE3 of the chunk.

const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const PERM = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];
const CHUNK_START = 1, CHUNK_END = 2, PARENT = 4, ROOT = 8;

const v = new Uint32Array(16), m = new Uint32Array(16), mt = new Uint32Array(16);

function g(a: number, b: number, c: number, d: number, x: number, y: number): void {
  v[a] = v[a]! + v[b]! + x; v[d] = rot(v[d]! ^ v[a]!, 16);
  v[c] = v[c]! + v[d]!; v[b] = rot(v[b]! ^ v[c]!, 12);
  v[a] = v[a]! + v[b]! + y; v[d] = rot(v[d]! ^ v[a]!, 8);
  v[c] = v[c]! + v[d]!; v[b] = rot(v[b]! ^ v[c]!, 7);
}
const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));

/** The compression function: 16 words out (the first 8 are the chaining value). */
function compress(cv: ArrayLike<number>, block: Uint32Array, counter: number, len: number, flags: number): Uint32Array {
  for (let i = 0; i < 8; i++) v[i] = cv[i]!;
  v[8] = IV[0]!; v[9] = IV[1]!; v[10] = IV[2]!; v[11] = IV[3]!;
  v[12] = counter >>> 0; v[13] = Math.floor(counter / 2 ** 32); v[14] = len; v[15] = flags;
  m.set(block);
  for (let r = 0; r < 7; r++) {
    g(0, 4, 8, 12, m[0]!, m[1]!); g(1, 5, 9, 13, m[2]!, m[3]!); g(2, 6, 10, 14, m[4]!, m[5]!); g(3, 7, 11, 15, m[6]!, m[7]!);
    g(0, 5, 10, 15, m[8]!, m[9]!); g(1, 6, 11, 12, m[10]!, m[11]!); g(2, 7, 8, 13, m[12]!, m[13]!); g(3, 4, 9, 14, m[14]!, m[15]!);
    for (let i = 0; i < 16; i++) mt[i] = m[PERM[i]!]!;
    m.set(mt);
  }
  const out = new Uint32Array(16);
  for (let i = 0; i < 8; i++) { out[i] = v[i]! ^ v[i + 8]!; out[i + 8] = v[i + 8]! ^ cv[i]!; }
  return out;
}

const words = (u: Uint8Array, p: number, n: number): Uint32Array => {
  const w = new Uint32Array(16);
  for (let i = 0; i < n; i++) w[i >> 2]! |= u[p + i]! << (8 * (i & 3));
  return w;
};

/** Output of one 1 KB chunk: either its chaining value, or the root output when it is the only chunk. */
function chunkOutput(u: Uint8Array, p: number, n: number, counter: number): { cv: Uint32Array; block: Uint32Array; len: number; flags: number } {
  let cv: ArrayLike<number> = IV;
  const blocks = Math.max(1, Math.ceil(n / 64));
  for (let b = 0; b < blocks - 1; b++) cv = compress(cv, words(u, p + b * 64, 64), counter, 64, b === 0 ? CHUNK_START : 0).subarray(0, 8);
  const last = n - (blocks - 1) * 64;
  return { cv: Uint32Array.from(cv), block: words(u, p + (blocks - 1) * 64, last), len: last, flags: (blocks === 1 ? CHUNK_START : 0) | CHUNK_END };
}

/** BLAKE3 of the data, first `outLen` bytes (≤ 32). */
export function blake3(u: Uint8Array, outLen = 32): Uint8Array {
  const nChunks = Math.max(1, Math.ceil(u.length / 1024));
  let rootCv: ArrayLike<number>, rootBlock: Uint32Array, rootLen: number, rootFlags: number;
  if (nChunks === 1) {
    const o = chunkOutput(u, 0, u.length, 0);
    rootCv = o.cv; rootBlock = o.block; rootLen = o.len; rootFlags = o.flags;
  } else {
    // a stack of chaining values merged as in the reference: a chunk's count of trailing zero bits = merges
    const stack: Uint32Array[] = [];
    for (let c = 0; c < nChunks - 1; c++) {
      const o = chunkOutput(u, c * 1024, 1024, c);
      let cv = compress(o.cv, o.block, c, o.len, o.flags).subarray(0, 8);
      let total = c + 1;
      while ((total & 1) === 0) {
        const left = stack.pop()!;
        const blk = new Uint32Array(16); blk.set(left); blk.set(cv, 8);
        cv = compress(IV, blk, 0, 64, PARENT).subarray(0, 8);
        total >>= 1;
      }
      stack.push(Uint32Array.from(cv));
    }
    const lastC = nChunks - 1, o = chunkOutput(u, lastC * 1024, u.length - lastC * 1024, lastC);
    let cv = compress(o.cv, o.block, lastC, o.len, o.flags).subarray(0, 8);
    // fold the stack right to left; the last merge is the root
    while (stack.length > 1) {
      const left = stack.pop()!;
      const blk = new Uint32Array(16); blk.set(left); blk.set(cv, 8);
      cv = compress(IV, blk, 0, 64, PARENT).subarray(0, 8);
    }
    const left = stack.pop()!;
    rootCv = IV; rootBlock = new Uint32Array(16); rootBlock.set(left); rootBlock.set(cv, 8); rootLen = 64; rootFlags = PARENT;
  }
  const out = compress(rootCv, rootBlock, 0, rootLen, rootFlags | ROOT);
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) bytes[i * 4 + k] = (out[i]! >>> (8 * k)) & 255;
  return bytes.subarray(0, outLen);
}
