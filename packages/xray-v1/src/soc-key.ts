// The file tables of Shadow of Chernobyl archives (gamedata.db*) are encrypted with the engine's simple cipher (xrCore trivial_encryptor):
// byte substitution via a 256-entry table + XOR with the random32 generator stream (seed = 0x08088405·seed + 1, the value is the high
// bits of the product with the range). The substitution table is built by permutations from its own seed, the stream from another.
// The keys (two seeds) are not built into the viewer: they are searched for in the user's game executable (XR_3DA.exe):
// the 32-bit values of its data sections are tried, and the right key is recognized because the archive's file table, after
// decryption, unpacks with LZHUF and parses without errors. The permutation count comes from a small set of powers of two.
import { lzhufDecompress } from './lzhuf';

export interface SocKey { tableSeed: number; encryptSeed: number; iterations: number }

/** The engine's random32 generator. */
function random32(seed: number): (range: number) => number {
  let s = seed >>> 0;
  return (range) => { s = (Math.imul(0x08088405, s) + 1) >>> 0; return range === 256 ? s >>> 24 : Math.floor((s * range) / 4294967296); };
}

/** Inverse substitution table (alphabet_back) for a seed and permutation count. */
export function socAlphabetBack(tableSeed: number, iterations: number): Uint8Array {
  // random(256) = the high byte of the new state (u64(seed)·256 >> 32)
  const a = new Uint8Array(256);
  let s = tableSeed >>> 0;
  for (let i = 0; i < 256; i++) a[i] = i;
  for (let i = 0; i < iterations; i++) {
    s = (Math.imul(0x08088405, s) + 1) >>> 0;
    const j = s >>> 24;
    let k: number;
    do { s = (Math.imul(0x08088405, s) + 1) >>> 0; k = s >>> 24; } while (j === k);
    const t = a[j]!; a[j] = a[k]!; a[k] = t;
  }
  const b = new Uint8Array(256);
  for (let i = 0; i < 256; i++) b[a[i]!] = i;
  return b;
}

export function socDecode(key: SocKey, src: Uint8Array, back = socAlphabetBack(key.tableSeed, key.iterations)): Uint8Array {
  const out = new Uint8Array(src.length), r = random32(key.encryptSeed);
  for (let i = 0; i < src.length; i++) out[i] = back[src[i]! ^ (r(256) & 255)]!;
  return out;
}

/** The inverse of socDecode (for tests: synthetic encrypted archives). */
export function socEncode(key: SocKey, src: Uint8Array): Uint8Array {
  const back = socAlphabetBack(key.tableSeed, key.iterations), a = new Uint8Array(256), r = random32(key.encryptSeed), out = new Uint8Array(src.length);
  for (let i = 0; i < 256; i++) a[back[i]!] = i;
  for (let i = 0; i < src.length; i++) out[i] = a[src[i]!]! ^ (r(256) & 255);
  return out;
}

/** 32-bit values (step 4) from the PE file's non-executable sections: seed candidates. */
export function peDataWords(exe: Uint8Array): Uint32Array {
  const dv = new DataView(exe.buffer, exe.byteOffset, exe.byteLength), out = new Set<number>();
  if (exe.length < 0x40 || dv.getUint16(0, true) !== 0x5a4d) return new Uint32Array(0);
  const pe = dv.getUint32(0x3c, true);
  if (pe + 24 > exe.length || dv.getUint32(pe, true) !== 0x4550) return new Uint32Array(0);
  const ns = dv.getUint16(pe + 6, true), opt = dv.getUint16(pe + 20, true);
  // writable data first (.data holds the global objects), then constants (.rdata)
  const order = Array.from({ length: ns }, (_, k) => k).sort((a, b) => {
    const w = (k: number) => (pe + 24 + opt + k * 40 + 40 <= exe.length && dv.getUint32(pe + 24 + opt + k * 40 + 36, true) & 0x80000000 ? 0 : 1);
    return w(a) - w(b);
  });
  for (const k of order) {
    const o = pe + 24 + opt + k * 40;
    if (o + 40 > exe.length) break;
    const name = String.fromCharCode(...exe.subarray(o, o + 8)).replace(/\0+$/, ''), raw = dv.getUint32(o + 16, true), ptr = dv.getUint32(o + 20, true), ch = dv.getUint32(o + 36, true);
    // data: initialized (0x40), not code (0x20000000 = executable); resources and relocations are skipped
    if (ch & 0x20000000 || !(ch & 0x40) || name === '.rsrc' || name === '.reloc') continue;
    for (let p = ptr; p + 4 <= Math.min(exe.length, ptr + raw); p += 4) { const v = dv.getUint32(p, true); if (v > 0xffff) out.add(v); }
  }
  return Uint32Array.from(out);
}

const ITERATIONS = [2048, 1024, 4096, 512];

/**
 * Key check: cheap first, the first bytes (a plausible size, the first table record: record length and the start of the name),
 * then in full (check = parsing the unpacked table and the record bounds).
 */
function tryKey(key: SocKey, back: Uint8Array, probe: Uint8Array, check: (table: Uint8Array) => boolean): boolean {
  // size (the first 4 bytes) without allocating memory
  let st = key.encryptSeed >>> 0, size = 0;
  for (let i = 0; i < 4; i++) { st = (Math.imul(0x08088405, st) + 1) >>> 0; size += back[probe[i]! ^ (st >>> 24)]! * 2 ** (8 * i); }
  if (size < 16 || size > 32 * probe.length + 1024) return false;
  try {
    // the first record length from the first 16 unpacked bytes
    const pre = lzhufDecompress(socDecode(key, probe.subarray(0, Math.min(probe.length, 24)), back).subarray(4), Math.min(size, 16)), bs0 = pre[0]! | (pre[1]! << 8);
    if (bs0 < 16 || bs0 > 520 || (pre.length > 14 && (pre[14]! < 0x20 || pre[14]! > 0x7e))) return false;
    const head = socDecode(key, probe.subarray(0, Math.min(probe.length, 512)), back);
    // the first table records: u16 length (16..520), a name of printable characters; the second record also has a plausible length
    const first = lzhufDecompress(head.subarray(4), Math.min(size, 600)), dv = new DataView(first.buffer);
    let q = 0;
    for (let rec = 0; rec < 2 && q + 2 <= first.length; rec++) {
      const bs = dv.getUint16(q, true);
      if (bs < 16 || bs > 520) return false;
      for (let k = q + 14; k < Math.min(first.length, q + 2 + bs - 4); k++) if (first[k]! < 0x20 || first[k]! > 0x7e) return false;
      q += 2 + bs;
    }
    return check(lzhufDecompress(socDecode(key, probe, back)));
  } catch { return false; }
}

/**
 * Find the key in the game executable. probe is an encrypted file table (chunk 1) of any archive, check verifies
 * the unpacked table. Search: for every table seed candidate and permutation count the expected 4th stream byte is known
 * (the high byte of the table size = 0); stream seed candidates are filtered by it and then checked in full.
 */
export function findSocKey(exe: Uint8Array, probe: Uint8Array, check: (table: Uint8Array) => boolean): SocKey | null {
  if (probe.length < 8) return null;
  const words = peDataWords(exe);
  // the first 4 stream bytes for every stream seed candidate: indexed by the 4th
  const byK3 = new Map<number, number[]>();
  for (const w of words) {
    const r = random32(w);
    r(256); r(256); r(256);
    const k3 = r(256) & 255;
    let l = byK3.get(k3);
    if (!l) byK3.set(k3, (l = []));
    l.push(w);
  }
  for (const iterations of ITERATIONS) {
    for (const tableSeed of words) {
      const back = socAlphabetBack(tableSeed, iterations);
      // back[c3 ^ k3] = 0 → k3 = c3 ^ alphabet[0]
      let a0 = 0;
      for (let i = 0; i < 256; i++) if (back[i] === 0) { a0 = i; break; }
      for (const encryptSeed of byK3.get(probe[3]! ^ a0) ?? []) {
        if (encryptSeed === tableSeed) continue;
        const key = { tableSeed, encryptSeed, iterations };
        if (tryKey(key, back, probe, check)) return key;
      }
    }
  }
  return null;
}
