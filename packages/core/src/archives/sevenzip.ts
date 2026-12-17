// 7z archives (builds of games, disc images packed with 7-Zip). Written after the public 7z format description
// (7zFormat.txt of the LZMA SDK): signature header, (encoded) header with pack info, folders of coders, substreams, file names.
// Coders: Copy, LZMA, LZMA2, BCJ x86, BCJ2, Delta, Deflate. Encrypted (AES) and PPMd/BZip2 archives are reported, not read.
// A solid folder is decoded as a stream through a window, so a file is read without unpacking the whole folder; reading files
// of one folder in order continues the same stream.
import { normPath } from '../binary';
import { bcj2Stream, bcjX86Stream, deltaStream } from '../codecs/bcj';
import { lzma2Stream, lzmaStream, type ByteSource, type ByteStream } from '../codecs/lzma';
import type { Archive, ArchiveEntry, BlobFile } from '../types';
import { createArchive, readRange } from './common';

export const SEVENZIP_MAGIC = [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c];
export const isSevenZip = (h: Uint8Array): boolean => SEVENZIP_MAGIC.every((b, i) => h[i] === b);

interface Coder { id: string; nIn: number; nOut: number; props: Uint8Array }
interface Folder {
  coders: Coder[];
  bind: Array<{ inIndex: number; outIndex: number }>;
  packed: number[];
  unpackSizes: number[];
  /** First pack stream of the folder. */
  packStart: number;
}
interface StreamsInfo { packPos: number; packSizes: number[]; folders: Folder[]; subSizes: number[][] }
interface SevenEntry extends ArchiveEntry { folder: number; offset: number }

class Reader {
  p = 0;
  constructor(readonly u: Uint8Array) {}
  byte(): number { if (this.p >= this.u.length) throw new Error('7z: заголовок обрезан'); return this.u[this.p++]!; }
  num(): number {
    const first = this.byte();
    let mask = 0x80, v = 0;
    for (let i = 0; i < 8; i++) {
      if ((first & mask) === 0) return v + (first & (mask - 1)) * 2 ** (8 * i);
      v += this.byte() * 2 ** (8 * i);
      mask >>= 1;
    }
    return v;
  }
  u32(): number { const v = (this.u[this.p]! | (this.u[this.p + 1]! << 8) | (this.u[this.p + 2]! << 16) | (this.u[this.p + 3]! << 24)) >>> 0; this.p += 4; return v; }
  bytes(n: number): Uint8Array { const b = this.u.subarray(this.p, this.p + n); this.p += n; return b; }
  bits(n: number): boolean[] {
    const out: boolean[] = [];
    let b = 0, m = 0;
    for (let i = 0; i < n; i++) { if (!m) { b = this.byte(); m = 0x80; } out.push((b & m) !== 0); m >>= 1; }
    return out;
  }
  /** CRC list: which are defined (the values themselves are not checked). */
  digests(n: number): boolean[] {
    const all = this.byte(), def = all ? new Array<boolean>(n).fill(true) : this.bits(n);
    for (const d of def) if (d) this.p += 4;
    return def;
  }
}

function readStreamsInfo(r: Reader): StreamsInfo {
  const si: StreamsInfo = { packPos: 0, packSizes: [], folders: [], subSizes: [] };
  let id = r.num(), folderCrc: boolean[] = [];
  if (id === 6) { // PackInfo
    si.packPos = r.num();
    const n = r.num();
    for (id = r.num(); id !== 0; id = r.num()) {
      if (id === 9) for (let i = 0; i < n; i++) si.packSizes.push(r.num());
      else if (id === 10) r.digests(n);
      else throw new Error(`7z: неизвестное свойство PackInfo ${id}`);
    }
    id = r.num();
  }
  if (id === 7) { // UnPackInfo
    if (r.num() !== 11) throw new Error('7z: нет списка папок');
    const n = r.num();
    if (r.byte() !== 0) throw new Error('7z: внешние папки не поддерживаются');
    let packStart = 0;
    for (let f = 0; f < n; f++) {
      const coders: Coder[] = [];
      const nc = r.num();
      for (let c = 0; c < nc; c++) {
        const flag = r.byte(), idb = r.bytes(flag & 0x0f);
        if (flag & 0x80) throw new Error('7z: альтернативные методы не поддерживаются');
        const nIn = flag & 0x10 ? r.num() : 1, nOut = flag & 0x10 ? r.num() : 1;
        const props = flag & 0x20 ? r.bytes(r.num()) : new Uint8Array(0);
        coders.push({ id: Array.from(idb, (b) => b.toString(16).padStart(2, '0')).join(''), nIn, nOut, props: props.slice() });
      }
      const totalOut = coders.reduce((a, c) => a + c.nOut, 0), totalIn = coders.reduce((a, c) => a + c.nIn, 0);
      const bind: Folder['bind'] = [];
      for (let i = 0; i < totalOut - 1; i++) bind.push({ inIndex: r.num(), outIndex: r.num() });
      const np = totalIn - bind.length, packed: number[] = [];
      if (np === 1) { for (let i = 0; i < totalIn; i++) if (!bind.some((b) => b.inIndex === i)) { packed.push(i); break; } }
      else for (let i = 0; i < np; i++) packed.push(r.num());
      si.folders.push({ coders, bind, packed, unpackSizes: [], packStart });
      packStart += np;
    }
    if (r.num() !== 12) throw new Error('7z: нет размеров папок');
    for (const f of si.folders) for (const c of f.coders) for (let i = 0; i < c.nOut; i++) f.unpackSizes.push(r.num());
    for (id = r.num(); id !== 0; id = r.num()) {
      if (id === 10) folderCrc = r.digests(n);
      else throw new Error(`7z: неизвестное свойство UnPackInfo ${id}`);
    }
    id = r.num();
  }
  const counts = si.folders.map(() => 1);
  si.subSizes = si.folders.map((f) => [folderSize(f)]);
  if (id === 8) { // SubStreamsInfo
    id = r.num();
    if (id === 13) { for (let i = 0; i < counts.length; i++) counts[i] = r.num(); id = r.num(); }
    si.subSizes = si.folders.map((f, i) => {
      const n = counts[i]!, total = folderSize(f), out: number[] = [];
      if (!n) return out;
      if (id === 9) { let sum = 0; for (let k = 0; k < n - 1; k++) { const s = r.num(); out.push(s); sum += s; } out.push(total - sum); }
      else out.push(total);
      return out;
    });
    if (id === 9) id = r.num();
    while (id !== 0) {
      if (id === 10) {
        // digests for streams whose CRC is not known from the folder
        let n = 0;
        si.folders.forEach((_, i) => { if (counts[i] !== 1 || !folderCrc[i]) n += counts[i]!; });
        r.digests(n);
      } else throw new Error(`7z: неизвестное свойство SubStreamsInfo ${id}`);
      id = r.num();
    }
    id = r.num();
  }
  if (id !== 0) throw new Error(`7z: ожидался конец StreamsInfo, а не ${id}`);
  return si;
}

/** Size of the folder's final output (the output stream not bound to any input). */
function folderSize(f: Folder): number {
  for (let i = f.unpackSizes.length - 1; i >= 0; i--) if (!f.bind.some((b) => b.outIndex === i)) return f.unpackSizes[i]!;
  return 0;
}

/** Reads a byte range of the archive file in pieces. */
function blobSource(file: BlobFile, start: number, size: number): ByteSource {
  let pos = start;
  const end = start + size;
  return {
    async read(max) {
      if (pos >= end) return null;
      const n = Math.min(end - pos, Math.max(max, 1 << 20));
      const u = await readRange(file, pos, pos + n);
      pos += n;
      return u;
    },
  };
}

const asSource = (s: ByteStream): ByteSource => ({ read: () => s.next() });

/** The decoding graph of a folder as a stream of its final output. */
function folderStream(file: BlobFile, si: StreamsInfo, fi: number): ByteStream {
  const f = si.folders[fi]!;
  const packOffsets: number[] = [];
  let off = 32 + si.packPos;
  for (let i = 0; i < si.packSizes.length; i++) { packOffsets.push(off); off += si.packSizes[i]!; }
  const inBase: number[] = [], outBase: number[] = [];
  let ia = 0, oa = 0;
  for (const c of f.coders) { inBase.push(ia); outBase.push(oa); ia += c.nIn; oa += c.nOut; }
  const coderOfOut = (o: number) => outBase.findIndex((b, i) => o >= b && o < b + f.coders[i]!.nOut);
  const inputStream = (inIndex: number): ByteStream => {
    const bound = f.bind.find((b) => b.inIndex === inIndex);
    if (bound) return outputStream(bound.outIndex);
    const k = f.packed.indexOf(inIndex);
    if (k < 0) throw new Error('7z: вход кодера не связан');
    const pi = f.packStart + k;
    const src = blobSource(file, packOffsets[pi]!, si.packSizes[pi]!);
    return { next: () => src.read(1 << 20) };
  };
  const outputStream = (outIndex: number): ByteStream => {
    const ci = coderOfOut(outIndex), c = f.coders[ci]!, size = f.unpackSizes[outIndex]!;
    const ins = Array.from({ length: c.nIn }, (_, k) => inputStream(inBase[ci]! + k));
    switch (c.id) {
      case '00': return ins[0]!;
      case '030101': return lzmaStream(asSource(ins[0]!), c.props, size);
      case '21': return lzma2Stream(asSource(ins[0]!), c.props, size);
      case '03030103': return bcjX86Stream(ins[0]!);
      case '0303011b': return bcj2Stream(ins[0]!, ins[1]!, ins[2]!, ins[3]!, size);
      case '03': return deltaStream(ins[0]!, c.props);
      case '040108': return inflateStream(ins[0]!);
      case '06f10701': throw new Error('7z: архив зашифрован (AES) — нужен пароль');
      case '030401': throw new Error('7z: сжатие PPMd не поддерживается');
      case '040202': throw new Error('7z: сжатие BZip2 не поддерживается');
      default: throw new Error(`7z: метод ${c.id} не поддерживается`);
    }
  };
  let main = -1;
  for (let i = 0; i < f.unpackSizes.length; i++) if (!f.bind.some((b) => b.outIndex === i)) main = i;
  return outputStream(main);
}

/** Deflate (method 040108) through the standard DecompressionStream. */
function inflateStream(src: ByteStream): ByteStream {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter(), reader = ds.readable.getReader();
  void (async () => {
    try { for (let b = await src.next(); b; b = await src.next()) await writer.write(b as Uint8Array<ArrayBuffer>); await writer.close(); }
    catch (e) { await writer.abort(e); }
  })();
  return { async next() { const r = await reader.read(); return r.done ? null : r.value; } };
}

async function readHeader(file: BlobFile): Promise<{ header: Uint8Array; base: StreamsInfo | null }> {
  const sig = await readRange(file, 0, 32);
  if (!isSevenZip(sig)) throw new Error(`${file.name}: не 7z`);
  const dv = new DataView(sig.buffer, sig.byteOffset, 32);
  const off = dv.getUint32(12, true) + dv.getUint32(16, true) * 2 ** 32, size = dv.getUint32(20, true) + dv.getUint32(24, true) * 2 ** 32;
  if (32 + off + size > file.size) throw new Error(`${file.name}: архив неполный (заголовок за концом файла — нужны все части .7z.001…?)`);
  let header = await readRange(file, 32 + off, 32 + off + size);
  // encoded (packed) header, possibly several times
  for (let guard = 0; header[0] === 0x17 && guard < 4; guard++) {
    const r = new Reader(header);
    r.p = 1;
    const si = readStreamsInfo(r);
    const s = folderStream(file, si, 0), parts: Uint8Array[] = [];
    let n = 0;
    for (let b = await s.next(); b; b = await s.next()) { parts.push(b.slice()); n += b.length; }
    header = new Uint8Array(n);
    let p = 0;
    for (const b of parts) { header.set(b, p); p += b.length; }
  }
  return { header, base: null };
}

export async function openSevenZip(file: BlobFile): Promise<Archive> {
  const { header } = await readHeader(file);
  const r = new Reader(header);
  if (r.num() !== 1) throw new Error(`${file.name}: 7z: нет заголовка`);
  let id = r.num(), si: StreamsInfo = { packPos: 0, packSizes: [], folders: [], subSizes: [] };
  if (id === 2) { for (let t = r.num(); t !== 0; t = r.num()) r.p += r.num(); id = r.num(); } // archive properties
  if (id === 3) { readStreamsInfo(r); id = r.num(); } // additional streams
  if (id === 4) { si = readStreamsInfo(r); id = r.num(); }
  const names: string[] = [];
  let empty: boolean[] = [], emptyFile: boolean[] = [], nFiles = 0;
  if (id === 5) {
    nFiles = r.num();
    for (let t = r.num(); t !== 0; t = r.num()) {
      const size = r.num(), end = r.p + size;
      if (t === 14) empty = r.bits(nFiles);
      else if (t === 15) emptyFile = r.bits(empty.filter(Boolean).length);
      else if (t === 17) {
        if (r.byte() !== 0) throw new Error('7z: внешние имена не поддерживаются');
        let s = '';
        while (r.p + 1 < end && names.length < nFiles) {
          const c = r.u[r.p]! | (r.u[r.p + 1]! << 8);
          r.p += 2;
          if (c === 0) { names.push(s); s = ''; } else s += String.fromCharCode(c);
        }
      }
      r.p = end;
    }
  }
  const entries: SevenEntry[] = [];
  let fi = 0, sub = 0, offset = 0, ei = 0;
  for (let i = 0; i < nFiles; i++) {
    const isEmpty = empty[i] ?? false;
    if (isEmpty) {
      const isFile = emptyFile[ei++] ?? false;
      if (isFile) entries.push({ path: normPath(names[i] ?? `file${i}`), size: 0, folder: -1, offset: 0 });
      continue;
    }
    while (fi < si.folders.length && sub >= si.subSizes[fi]!.length) { fi++; sub = 0; offset = 0; }
    if (fi >= si.folders.length) break;
    const size = si.subSizes[fi]![sub]!;
    entries.push({ path: normPath(names[i] ?? `file${i}`), size, folder: fi, offset });
    offset += size; sub++;
  }
  // a decoder per folder that continues forward reads
  const open = new Map<number, { s: ByteStream; pos: number; buf: Uint8Array; bufPos: number }>();
  const readFolder = async (folder: number, start: number, size: number): Promise<Uint8Array> => {
    let st = open.get(folder);
    if (!st || st.pos - (st.buf.length - st.bufPos) > start) { st = { s: folderStream(file, si, folder), pos: 0, buf: new Uint8Array(0), bufPos: 0 }; open.set(folder, st); }
    const out = new Uint8Array(size);
    let o = 0;
    // position of buf[bufPos] in the folder output
    let at = st.pos - (st.buf.length - st.bufPos);
    while (o < size) {
      if (st.bufPos >= st.buf.length) {
        const b = await st.s.next();
        if (!b) throw new Error('7z: данные папки кончились раньше времени');
        st.buf = b; st.bufPos = 0; st.pos += b.length;
      }
      const avail = st.buf.length - st.bufPos;
      if (at < start) { const skip = Math.min(avail, start - at); st.bufPos += skip; at += skip; continue; }
      const n = Math.min(avail, size - o);
      out.set(st.buf.subarray(st.bufPos, st.bufPos + n), o);
      st.bufPos += n; o += n; at += n;
    }
    return out;
  };
  return createArchive<SevenEntry>({
    name: file.name,
    kind: '7z',
    version: 0,
    entries,
    read: (e) => (e.folder < 0 || !e.size ? Promise.resolve(new Uint8Array(0)) : readFolder(e.folder, e.offset, e.size)),
  });
}

/** A split archive (name.7z.001, .002…): the parts found among the siblings, joined into one file. */
export function joinVolumes(file: BlobFile, siblings: readonly BlobFile[]): BlobFile {
  const m = /^(.*)\.(\d{3})$/.exec(file.name);
  if (!m) return file;
  const base = m[1]!.toLowerCase(), parts = new Map<number, BlobFile>([[+m[2]!, file]]);
  for (const s of siblings) {
    const k = /^(.*)\.(\d{3})$/.exec(s.name);
    if (k && k[1]!.toLowerCase() === base) parts.set(+k[2]!, s);
  }
  const list: BlobFile[] = [];
  for (let i = 1; parts.has(i); i++) list.push(parts.get(i)!);
  if (list.length < 2 || list[0] !== parts.get(1)) return file;
  return Object.assign(new Blob(list as Blob[]), { name: m[1]! }) as unknown as BlobFile;
}
