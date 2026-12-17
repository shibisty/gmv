// Inno Setup installers (setup.exe, with setup-1.bin… next to it): the files the installer would copy, as an archive.
// Written after the format as documented by innoextract (zlib licence); the code here is our own. Supported: setup data
// 1.3–6.4 (ANSI and Unicode), headers in LZMA or zlib, file chunks stored, zlib, LZMA, LZMA2; the x86 call filters;
// data embedded in the .exe or in slices setup-1.bin, setup-1a.bin…; checksums CRC32/Adler32/MD5/SHA-1/SHA-256 are checked.
// Encrypted chunks and BZip2 are reported. Repacks that unpack their own archives from [Code] give those archives as files.
import { baseName } from '../binary';
import { lzma2Stream, lzmaStream, type ByteSource, type ByteStream } from '../codecs/lzma';
import type { Archive, ArchiveEntry, BlobFile } from '../types';
import { createArchive, readRange } from './common';
import { innoPath, isAmbiguous, modernLayout, nextInnoVersion, parseInnoSetup, parseInnoVersion, parseModernInnoSetup, V, type InnoData, type InnoSetupInfo, type InnoVersion } from './inno-setup';

const LOADER_MAGICS: [number[], number][] = [
  [[0x72, 0x44, 0x6c, 0x50, 0x74, 0x53, 0x30, 0x32, 0x87, 0x65, 0x56, 0x78], V(1, 2, 10)],
  [[0x72, 0x44, 0x6c, 0x50, 0x74, 0x53, 0x30, 0x34, 0x87, 0x65, 0x56, 0x78], V(4, 0, 0)],
  [[0x72, 0x44, 0x6c, 0x50, 0x74, 0x53, 0x30, 0x35, 0x87, 0x65, 0x56, 0x78], V(4, 0, 3)],
  [[0x72, 0x44, 0x6c, 0x50, 0x74, 0x53, 0x30, 0x36, 0x87, 0x65, 0x56, 0x78], V(4, 0, 10)],
  [[0x72, 0x44, 0x6c, 0x50, 0x74, 0x53, 0x30, 0x37, 0x87, 0x65, 0x56, 0x78], V(4, 1, 6)],
  [[0x72, 0x44, 0x6c, 0x50, 0x74, 0x53, 0xcd, 0xe6, 0xd7, 0x7b, 0x0b, 0x2a], V(5, 1, 5)],
  [[0x6e, 0x53, 0x35, 0x57, 0x37, 0x64, 0x54, 0x83, 0xaa, 0x1b, 0x0f, 0x6a], V(5, 1, 5)],
];

const CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
const crc32 = (u: Uint8Array, crc = 0): number => { let c = ~crc; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]!) & 0xff]! ^ (c >>> 8); return ~c >>> 0; };
const le32 = (u: Uint8Array, p: number) => (u[p]! | (u[p + 1]! << 8) | (u[p + 2]! << 16) | (u[p + 3]! << 24)) >>> 0;

interface Offsets { headerOffset: number; dataOffset: number }

/** The setup loader table: a pointer at 0x30 (before 5.1.5) or a table found by its magic (a PE resource since 5.1.5). */
async function findOffsets(file: BlobFile): Promise<Offsets | null> {
  const head = await readRange(file, 0, Math.min(file.size, 64));
  if (head[0] === 0x49 && String.fromCharCode(...head.subarray(0, 21)).startsWith('Inno Setup')) return { headerOffset: 0, dataOffset: 0 }; // setup-0.bin
  if (head[0] !== 0x4d || head[1] !== 0x5a) return null;
  if (le32(head, 0x30) === 0x6f6e6e49) {
    const off = le32(head, 0x34), not = le32(head, 0x38);
    if (off === (~not >>> 0)) { const t = await table(file, off); if (t) return t; }
  }
  // the resource lies in the loader stub, before the appended setup data: scan its first megabytes
  const STEP = 1 << 22, LIMIT = Math.min(file.size, 1 << 25);
  for (let at = 0; at < LIMIT; at += STEP - 16) {
    const buf = await readRange(file, at, Math.min(LIMIT, at + STEP));
    for (let i = buf.indexOf(0x72); i >= 0 && i + 12 <= buf.length; i = buf.indexOf(0x72, i + 1)) {
      if (buf[i + 1] !== 0x44 || buf[i + 2] !== 0x6c) continue;
      const t = await table(file, at + i);
      if (t) return t;
    }
    for (let i = buf.indexOf(0x6e); i >= 0 && i + 12 <= buf.length; i = buf.indexOf(0x6e, i + 1)) {
      if (buf[i + 1] !== 0x53 || buf[i + 2] !== 0x35) continue;
      const t = await table(file, at + i);
      if (t) return t;
    }
    if (at + STEP >= LIMIT) break;
  }
  return null;
}

async function table(file: BlobFile, pos: number): Promise<Offsets | null> {
  const u = await readRange(file, pos, Math.min(file.size, pos + 64));
  const m = LOADER_MAGICS.find(([magic]) => magic.every((b, i) => u[i] === b));
  if (!m) return null;
  const ver = m[1];
  let p = 12;
  const rd = () => { const v = le32(u, p); p += 4; return v; };
  const rd64 = () => { const lo = rd(), hi = rd(); return hi * 2 ** 32 + lo; };
  let headerOffset: number, dataOffset: number;
  const revision = ver >= V(5, 1, 5) ? rd() : 0;
  if (revision >= 2) {
    // Inno Setup 6.5+: 64-bit offsets, padding before the table CRC
    rd64(); rd64(); rd(); rd(); // total size, exe offset, exe size, exe CRC
    headerOffset = rd64(); dataOffset = rd64(); rd();
  } else {
    rd(); rd(); // total size, exe offset
    if (ver < V(4, 1, 6)) rd(); // exe compressed size
    rd(); rd(); // exe uncompressed size, checksum
    if (ver < V(4, 0, 0)) rd(); // message offset
    headerOffset = rd(); dataOffset = rd();
  }
  if (ver >= V(4, 0, 10) && crc32(u.subarray(0, p)) !== le32(u, p)) return null;
  if (headerOffset >= file.size || dataOffset >= file.size) return null;
  return { headerOffset, dataOffset };
}

/** One header block: CRC-checked 4 KB pieces, then LZMA1 (props + raw stream) or zlib. Returns the block and the next offset. */
async function readBlock(file: BlobFile, pos: number, ver: InnoVersion, block64 = false): Promise<[Uint8Array, number]> {
  const h = await readRange(file, pos, pos + 13);
  let stored: number, method: 'stored' | 'zlib' | 'lzma1', hlen: number;
  if (block64) {
    if (crc32(h.subarray(4, 13)) !== le32(h, 0)) throw new Error('Inno Setup: повреждён заголовок блока');
    stored = le32(h, 4) + le32(h, 8) * 2 ** 32; method = h[12] ? 'lzma1' : 'stored'; hlen = 13;
  } else if (ver.v >= V(4, 0, 9)) {
    if (crc32(h.subarray(4, 9)) !== le32(h, 0)) throw new Error('Inno Setup: повреждён заголовок блока');
    stored = le32(h, 4); method = h[8] ? (ver.v >= V(4, 1, 6) ? 'lzma1' : 'zlib') : 'stored'; hlen = 9;
  } else {
    if (crc32(h.subarray(4, 12)) !== le32(h, 0)) throw new Error('Inno Setup: повреждён заголовок блока');
    const comp = le32(h, 4), unc = le32(h, 8);
    if (comp === 0xffffffff) { stored = unc; method = 'stored'; } else { stored = comp; method = 'zlib'; }
    stored += Math.ceil(stored / 4096) * 4;
    hlen = 12;
  }
  const raw = await readRange(file, pos + hlen, pos + hlen + stored);
  if (raw.length < stored) throw new Error('Inno Setup: заголовок обрывается');
  const parts: Uint8Array[] = [];
  for (let p = 0; p < raw.length;) {
    const n = Math.min(4096, raw.length - p - 4);
    if (n <= 0) throw new Error('Inno Setup: лишние байты в блоке');
    const piece = raw.subarray(p + 4, p + 4 + n);
    if (crc32(piece) !== le32(raw, p)) throw new Error('Inno Setup: контрольная сумма блока не сошлась');
    parts.push(piece);
    p += 4 + n;
  }
  const data = concat(parts);
  let out: Uint8Array;
  if (method === 'stored') out = data;
  else if (method === 'zlib') out = await inflate(data, 'deflate');
  else out = await collect(lzmaStream(memSource(data.subarray(5)), data.subarray(0, 5), Infinity), true);
  return [out, pos + hlen + stored];
}

const concat = (parts: Uint8Array[]): Uint8Array => {
  if (parts.length === 1) return parts[0]!;
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

const memSource = (u: Uint8Array): ByteSource => { let p = 0; return { async read(n) { if (p >= u.length) return null; const r = u.subarray(p, p + n); p += r.length; return r; } }; };

/** All output of a stream; with `lenient` a decoder error at the very end of the input (no end marker) ends the data. */
async function collect(s: ByteStream, lenient = false): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  try { for (let b = await s.next(); b; b = await s.next()) parts.push(b); } catch (e) { if (!lenient || !parts.length) throw e; }
  return concat(parts);
}

async function inflate(u: Uint8Array, format: 'deflate' | 'deflate-raw'): Promise<Uint8Array> {
  return collect(inflateStream(memSource(u), format));
}

/** zlib through DecompressionStream, pulled piece by piece. */
function inflateStream(src: ByteSource, format: 'deflate' | 'deflate-raw' = 'deflate'): ByteStream {
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter(), reader = ds.readable.getReader();
  let feeding: Promise<void> | null = null, srcError: unknown = null;
  const feed = async () => {
    let b: Uint8Array | null;
    for (;;) {
      try { b = await src.read(1 << 20); } catch (e) { srcError = e; await writer.abort(e).catch(() => {}); return; }
      try { if (!b) { await writer.close(); return; } await writer.write(b as Uint8Array<ArrayBuffer>); } catch { return; /* the reader reports it */ }
    }
  };
  return {
    async next() {
      feeding ??= feed();
      try {
        const r = await reader.read();
        return r.done ? null : r.value;
      } catch (e) {
        if (srcError) throw srcError;
        const err = e as Error & { cause?: Error };
        throw new Error(`Inno Setup: данные zlib повреждены (${err.cause?.message || err.message || 'ошибка распаковки'})`);
      }
    },
  };
}

interface InnoEntry extends ArchiveEntry { size: number; data: InnoData; index: number }

/** Data of the setup: a byte range of the .exe, or slices setup-1.bin, setup-2.bin (setup-1a.bin… with several slices per disk). */
class Slices {
  private cache = new Map<number, Promise<{ blob: BlobFile; size: number; start: number }>>();
  constructor(private exe: BlobFile, private dataOffset: number, private names: string[], private siblings: readonly BlobFile[], private perDisk: number) {}
  private name(base: string, slice: number): string {
    if (this.perDisk <= 1) return `${base}-${slice + 1}.bin`;
    return `${base}-${Math.floor(slice / this.perDisk) + 1}${String.fromCharCode(97 + (slice % this.perDisk))}.bin`;
  }
  open(slice: number): Promise<{ blob: BlobFile; size: number; start: number }> {
    let p = this.cache.get(slice);
    if (!p) {
      p = (async () => {
        const wanted = this.names.map((b) => this.name(b, slice).toLowerCase());
        const blob = this.siblings.find((s) => wanted.includes(s.name.toLowerCase()));
        if (!blob) throw new Error(`Inno Setup: нужен файл данных ${this.name(this.names[0]!, slice)} — выберите его вместе с установщиком`);
        const h = await readRange(blob, 0, 16);
        const magic = String.fromCharCode(...h.subarray(0, 8));
        if (magic === 'idskb32\x1a') return { blob, size: Math.min(le32(h, 8) + le32(h, 12) * 2 ** 32, blob.size), start: 16 }; // 6.5.2+
        if (magic !== 'idska16\x1a' && magic !== 'idska32\x1a') throw new Error(`${blob.name}: не файл данных Inno Setup`);
        return { blob, size: Math.min(le32(h, 8), blob.size), start: 12 };
      })();
      this.cache.set(slice, p);
    }
    return p;
  }
  /** A byte source from (slice, offset), continuing into the next slices, limited to `length` bytes. */
  source(slice: number, offset: number, length: number): ByteSource {
    let left = length, cur = slice, pos = offset;
    return {
      read: async (max) => {
        if (left <= 0) return null;
        if (this.dataOffset || !this.names.length) {
          const start = this.dataOffset + pos, n = Math.min(max, left);
          const b = await readRange(this.exe, start, Math.min(this.exe.size, start + n));
          pos += b.length; left -= b.length;
          return b.length ? b : null;
        }
        let s = await this.open(cur);
        if (pos >= s.size) { cur++; s = await this.open(cur); pos = s.start; }
        const n = Math.min(max, left, s.size - pos);
        const b = await readRange(s.blob, pos, pos + n);
        pos += b.length; left -= b.length;
        return b.length ? b : null;
      },
    };
  }
}

/** Remove Inno's x86 CALL/JMP address transform (versions 4.1.8–5.1.x: 4108; 5.2.0+: 5200 / 5309 with the high-byte flip). */
function unfilter(u: Uint8Array, kind: 4108 | 5200 | 5309): Uint8Array {
  if (kind === 4108) {
    let addr = 0, left = 0;
    for (let i = 0; i < u.length; i++) {
      const b = u[i]!;
      if (left === 0) { if (b === 0xe8 || b === 0xe9) { addr = (-(i + 5)) >>> 0; left = 4; } }
      else { addr = (addr + b) >>> 0; u[i] = addr & 255; addr >>>= 8; left--; }
    }
    return u;
  }
  const flip = kind === 5309;
  for (let i = 0; i < u.length;) {
    const b = u[i++]!;
    if (b !== 0xe8 && b !== 0xe9) continue;
    if (0x10000 - ((i - 1) % 0x10000) < 5) continue;
    if (i + 4 > u.length) break;
    if (u[i + 3] === 0x00 || u[i + 3] === 0xff) {
      const addr = (i + 4) & 0xffffff;
      const rel = ((u[i]! | (u[i + 1]! << 8) | (u[i + 2]! << 16)) - addr) & 0xffffff;
      u[i] = rel & 255; u[i + 1] = (rel >> 8) & 255; u[i + 2] = (rel >> 16) & 255;
      if (flip && rel & 0x800000) u[i + 3] = ~u[i + 3]! & 255;
    }
    i += 4;
  }
  return u;
}

async function verify(u: Uint8Array, c: InnoData['checksum']): Promise<boolean> {
  const eq = (a: Uint8Array) => a.length === c.value.length && a.every((x, i) => x === c.value[i]);
  switch (c.type) {
    case 'crc32': return crc32(u) === le32(c.value, 0);
    case 'adler32': {
      let a = 1, b = 0;
      for (let i = 0; i < u.length;) { const end = Math.min(u.length, i + 5552); for (; i < end; i++) { a += u[i]!; b += a; } a %= 65521; b %= 65521; }
      return ((b << 16) | a) >>> 0 === le32(c.value, 0);
    }
    case 'md5': return eq(md5(u));
    case 'sha1': case 'sha256': {
      const subtle = globalThis.crypto?.subtle;
      if (!subtle) return true;
      return eq(new Uint8Array(await subtle.digest(c.type === 'sha1' ? 'SHA-1' : 'SHA-256', u as Uint8Array<ArrayBuffer>)));
    }
  }
}

/** MD5 (RFC 1321), for the checksums of Inno Setup 4.2–5.3. */
function md5(msg: Uint8Array): Uint8Array {
  const K = new Int32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0;
  const len = msg.length, padded = new Uint8Array(((len + 8) >> 6) * 64 + 64);
  padded.set(msg); padded[len] = 0x80;
  const bits = len * 8;
  for (let i = 0; i < 8; i++) padded[padded.length - 8 + i] = Math.floor(bits / 2 ** (8 * i)) & 255;
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  const M = new Int32Array(16);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) M[i] = le32(padded, off + i * 4) | 0;
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f: number, g: number;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) & 15; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) & 15; }
      else { f = c ^ (b | ~d); g = (7 * i) & 15; }
      const t = d; d = c; c = b;
      const x = (a + f + K[i]! + M[g]!) | 0, s = S[((i >> 4) << 2) + (i & 3)]!;
      b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
      a = t;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  const out = new Uint8Array(16);
  [a0, b0, c0, d0].forEach((v, i) => { for (let k = 0; k < 4; k++) out[i * 4 + k] = (v >>> (8 * k)) & 255; });
  return out;
}

/** Whether a file can be an Inno Setup installer or its setup-0.bin. */
export async function isInnoSetup(file: BlobFile): Promise<boolean> {
  return (await findOffsets(file)) !== null;
}

/** The version and both decompressed header blocks of an installer. */
export async function readInnoBlocks(file: BlobFile): Promise<{ offsets: Offsets; version: InnoVersion; block1: Uint8Array; block2: Uint8Array; modern: boolean }> {
  const offsets = await findOffsets(file);
  if (!offsets) throw new Error(`${file.name}: не установщик Inno Setup`);
  const verRaw = await readRange(file, offsets.headerOffset, offsets.headerOffset + 64);
  const version = parseInnoVersion(verRaw);
  if (version.v < V(1, 3, 0)) throw new Error('Inno Setup: 16-битные установщики 1.2 не поддерживаются');
  const modern = modernLayout(version.text);
  let pos = offsets.headerOffset + 64;
  if (modern?.encHeader) {
    const e = await readRange(file, pos, pos + 4 + modern.encHeader);
    if (crc32(e.subarray(4)) !== le32(e, 0)) throw new Error('Inno Setup: повреждён заголовок шифрования');
    if (e[4] === 2) throw new Error('Inno Setup: установщик целиком зашифрован (нужен пароль)');
    pos += 4 + modern.encHeader;
  }
  const [block1, next] = await readBlock(file, pos, version, modern?.block64);
  const [block2] = await readBlock(file, next, version, modern?.block64);
  return { offsets, version, block1, block2, modern: !!modern };
}

export async function readInnoSetupInfo(file: BlobFile): Promise<{ info: InnoSetupInfo; offsets: Offsets }> {
  const { offsets, version, block1: b1, block2: b2, modern } = await readInnoBlocks(file);
  if (modern) return { info: parseModernInnoSetup(b1, b2, version), offsets };
  // versions that share a data string are told apart by trying each layout
  const listed = version.v;
  let ambiguous = !version.known || isAmbiguous(version.v), err: unknown = null;
  for (;;) {
    try { return { info: parseInnoSetup(b1, b2, version), offsets }; }
    catch (e) {
      err ??= e;
      const n = nextInnoVersion(version);
      if (!ambiguous || !n) break;
      version.v = n;
      ambiguous = isAmbiguous(n);
    }
  }
  version.v = listed;
  throw err instanceof Error ? new Error(`${file.name}: ${err.message} (данные ${version.text})`) : err;
}

export async function openInnoSetup(file: BlobFile, siblings: readonly BlobFile[] = []): Promise<Archive | null> {
  const offsets = await findOffsets(file);
  if (!offsets) return null;
  const { info } = await readInnoSetupInfo(file);
  const { header: h, data } = info;
  const entries: InnoEntry[] = [];
  const seen = new Set<string>();
  for (const f of info.files) {
    if (!f.userFile || f.location >= data.length) continue;
    let path = innoPath(f.path);
    if (!path) continue;
    // the same path from several components or languages: the later ones get a suffix
    for (let k = 2; seen.has(path.toLowerCase()); k++) path = innoPath(f.path).replace(/(\.[^./]*)?$/, `.${k}$1`);
    seen.add(path.toLowerCase());
    entries.push({ path, size: data[f.location]!.size, data: data[f.location]!, index: f.location });
  }
  const exeBase = baseName(file.name).replace(/\.[^.]*$/, '');
  const names = [exeBase, h.baseFilename.replace(/[\\/]/g, '_'), 'setup'].filter((n, i, a) => n && a.indexOf(n) === i);
  if (info.version.v < V(4, 1, 7) && h.baseFilename) names.unshift(names.splice(1, 1)[0]!);
  const slices = new Slices(file, offsets.dataOffset, offsets.dataOffset ? [] : names, siblings, h.slicesPerDisk || 1);
  // one open chunk: files of a chunk read in order continue its decoder
  let cur: { key: string; s: ByteStream; pos: number; buf: Uint8Array; bufPos: number } | null = null;
  const chunkStream = async (d: InnoData): Promise<ByteStream> => {
    const src = slices.source(d.firstSlice, d.chunkOffset, d.chunkSize + 4);
    const magic = await src.read(4);
    if (!magic || String.fromCharCode(...magic) !== 'zlb\x1a') throw new Error('Inno Setup: неверный блок данных (zlb)');
    if (d.encrypted) throw new Error('Inno Setup: файлы зашифрованы (нужен пароль)');
    const method = !d.compressed ? 'stored' : d.bzipped ? 'bzip2' : h.compression;
    if (method === 'stored') return { next: () => src.read(1 << 20) };
    if (method === 'zlib') return inflateStream(src);
    if (method === 'lzma1') { const p = await readExact(src, 5); return lzmaStream(src, p, Infinity); }
    if (method === 'lzma2') { const p = await readExact(src, 1); return lzma2Stream(src, p, Infinity); }
    if (method === 'zstd') throw new Error('Inno Setup: сжатие Zstandard (Inno Setup 7) пока не поддерживается');
    throw new Error(`Inno Setup: сжатие ${method} не поддерживается`);
  };
  const read = async (e: InnoEntry): Promise<Uint8Array> => {
    const d = e.data;
    if (!d.size) return new Uint8Array(0);
    const key = `${d.firstSlice}:${d.chunkOffset}`;
    if (!cur || cur.key !== key || cur.pos - (cur.buf.length - cur.bufPos) > d.fileOffset) cur = { key, s: await chunkStream(d), pos: 0, buf: new Uint8Array(0), bufPos: 0 };
    const st = cur, out = new Uint8Array(d.size);
    let at = st.pos - (st.buf.length - st.bufPos), o = 0;
    while (o < d.size) {
      if (st.bufPos >= st.buf.length) {
        let b: Uint8Array | null;
        try { b = await st.s.next(); } catch (err) { cur = null; throw err; }
        if (!b) { cur = null; throw new Error(`Inno Setup: ${e.path}: данные обрываются`); }
        st.buf = b; st.bufPos = 0; st.pos += b.length;
      }
      const avail = st.buf.length - st.bufPos;
      if (at < d.fileOffset) { const k = Math.min(avail, d.fileOffset - at); st.bufPos += k; at += k; continue; }
      const n = Math.min(avail, d.size - o);
      out.set(st.buf.subarray(st.bufPos, st.bufPos + n), o);
      st.bufPos += n; o += n; at += n;
    }
    if (d.filter) unfilter(out, d.filter);
    if (!(await verify(out, d.checksum))) throw new Error(`Inno Setup: ${e.path}: контрольная сумма не сошлась`);
    return out;
  };
  return createArchive<InnoEntry>({ name: file.name, kind: 'inno', version: info.version.v, entries, read });
}

async function readExact(src: ByteSource, n: number): Promise<Uint8Array> {
  const b = await src.read(n);
  if (!b || b.length < n) throw new Error('Inno Setup: данные обрываются');
  return b;
}
