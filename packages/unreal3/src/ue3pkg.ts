// Unreal Engine 3 packages (.upk, .u, .ut3; checked on Unreal Tournament 3, version 512): the file summary, packages
// compressed as a whole (LZO / zlib chunks: the tables and objects live in the uncompressed stream), names, imports,
// exports, tagged properties and bulk data.
//   Xbox 360 packages (.xxx) are big-endian and LZX-compressed; Core, Engine and the game's script packages are compressed as
//   a whole (the file is one chunk).
//   Summary: Tag, Version u16, Licensee u16, HeadersSize, PackageGroup (FString), PackageFlags, NameCount/Offset,
//     ExportCount/Offset, ImportCount/Offset, DependsOffset (415+), cross-level guid tables (623+), ThumbnailTableOffset (584+), Guid, Generations [{exports, names, net objects}],
//     EngineVersion, CookerVersion, CompressionFlags, CompressedChunks [{uncompressed offset, size, compressed offset, size}]
//   Name: FString, u64 flags. FName in data: name index i32 + number i32.
//   Import: class package, class name (FName), outer i32, object name (FName).
//   Export: class, super, outer i32, name (FName), archetype, flags u64, size, offset, component map (< 543),
//     export flags, net object counts [], guid, package flags (475+).
import { lzo1xDecompress, lzxDecompress, xmemDecompress } from '@gmvjs/codecs';
import { inflateZlib } from '@gmvjs/core';

export const UE3_MAGIC = 0x9e2a83c1;

export class Reader3 {
  dv: DataView;
  pos = 0;
  /** Little-endian (PC); Xbox 360 and PS3 packages are big-endian. */
  le: boolean;
  constructor(public u8: Uint8Array, public pkg?: UPackage3, le?: boolean) { this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); this.le = le ?? pkg?.le ?? true; }
  need(n: number): void { if (n < 0 || this.pos + n > this.u8.length) throw new Error(`UE3: чтение за концом данных (${this.pos}+${n} > ${this.u8.length})`); }
  u8v(): number { this.need(1); return this.u8[this.pos++]!; }
  u16(): number { this.need(2); const v = this.dv.getUint16(this.pos, this.le); this.pos += 2; return v; }
  i16(): number { this.need(2); const v = this.dv.getInt16(this.pos, this.le); this.pos += 2; return v; }
  i32(): number { this.need(4); const v = this.dv.getInt32(this.pos, this.le); this.pos += 4; return v; }
  u32(): number { this.need(4); const v = this.dv.getUint32(this.pos, this.le); this.pos += 4; return v; }
  f32(): number { this.need(4); const v = this.dv.getFloat32(this.pos, this.le); this.pos += 4; return v; }
  vec(): [number, number, number] { return [this.f32(), this.f32(), this.f32()]; }
  bytes(n: number): Uint8Array { this.need(n); const b = this.u8.subarray(this.pos, this.pos + n); this.pos += n; return b; }
  skip(n: number): void { this.need(n); this.pos += n; }
  /** FString: i32 length (negative = UTF-16), with the terminating zero. */
  str(): string {
    const n = this.i32();
    if (!n) return '';
    if (n > 0) { this.need(n); const s = new TextDecoder('latin1').decode(this.u8.subarray(this.pos, this.pos + n - 1)); this.pos += n; return s; }
    const m = -n; this.need(m * 2);
    let s = '';
    for (let i = 0; i < m - 1; i++) s += String.fromCharCode(this.dv.getUint16(this.pos + i * 2, this.le));
    this.pos += m * 2;
    return s;
  }
  /** FName: index into the name table and a number (Name_N is written as N + 1). */
  fname(): string {
    const i = this.i32(), n = this.i32(), s = this.pkg?.names[i] ?? `name#${i}`;
    return n ? `${s}_${n - 1}` : s;
  }
  /** TArray: i32 count, then items. */
  arr<T>(fn: (r: Reader3) => T, max = 4_000_000): T[] {
    const n = this.i32();
    if (n < 0 || n > max) throw new Error(`UE3: неверная длина массива ${n} @${this.pos}`);
    const out: T[] = [];
    for (let i = 0; i < n; i++) out.push(fn(this));
    return out;
  }
  /** Bulk-serialized array: element size, count, raw data. */
  bulk(): { size: number; count: number; data: Uint8Array } {
    const size = this.i32(), count = this.i32();
    if (size < 0 || count < 0 || size * count > this.u8.length) throw new Error(`UE3: неверный массив ${count} × ${size} @${this.pos}`);
    return { size, count, data: this.bytes(size * count) };
  }
}

export interface Import3 { classPackage: string; className: string; outer: number; name: string }
export interface Export3 { classIndex: number; superIndex: number; outer: number; name: string; archetype: number; flags: number; flagsHi: number; size: number; offset: number; className: string }

/** Reads ranges of the (uncompressed) package stream. */
export type RangeReader = (start: number, end: number) => Promise<Uint8Array>;

interface Chunk { uOff: number; uSize: number; cOff: number; cSize: number }

/** Compression flags: 1 = zlib, 2 = LZO, 4 = LZX (Xbox 360). */
export const COMPRESS_ZLIB = 1, COMPRESS_LZO = 2, COMPRESS_LZX = 4;

/** One compressed block: LZX is tried raw first, then with XMemCompress frame headers. */
async function decompressBlock(part: Uint8Array, flags: number, us: number, out: Uint8Array): Promise<void> {
  if (flags & COMPRESS_LZO) { lzo1xDecompress(part, 0, out); return; }
  if (flags & COMPRESS_ZLIB) { out.set((await inflateZlib(part)).subarray(0, us)); return; }
  if (flags & COMPRESS_LZX) {
    try { out.set(lzxDecompress(part, 0, part.length, us)); } catch { out.set(xmemDecompress(part, 0, part.length, us)); }
    return;
  }
  throw new Error(`UE3: сжатие ${flags} не поддерживается`);
}

/** Decompress one chunk: a header (tag, block size, compressed and uncompressed size), block sizes, then the blocks. */
export async function decompressChunk(src: Uint8Array, flags: number, uSize: number, le = true): Promise<Uint8Array> {
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  if (dv.getUint32(0, le) !== UE3_MAGIC) throw new Error('UE3: повреждён сжатый блок (нет сигнатуры)');
  const blockSize = dv.getInt32(4, le) || 0x20000, total = dv.getInt32(12, le);
  const nBlocks = Math.ceil(total / blockSize), out = new Uint8Array(Math.max(uSize, total));
  let p = 16 + nBlocks * 8, o = 0;
  for (let b = 0; b < nBlocks; b++) {
    const cs = dv.getInt32(16 + b * 8, le), us = dv.getInt32(20 + b * 8, le);
    await decompressBlock(src.subarray(p, p + cs), flags, us, out.subarray(o, o + us));
    p += cs; o += us;
  }
  return out;
}

/** A package compressed as a whole (Xbox 360 Core.xxx, Engine.xxx…): the file is one chunk; the method is guessed. */
export async function decompressWholeFile(src: Uint8Array, le: boolean): Promise<Uint8Array> {
  const total = new DataView(src.buffer, src.byteOffset, src.byteLength).getInt32(12, le);
  let last: unknown;
  for (const f of [COMPRESS_LZX, COMPRESS_ZLIB, COMPRESS_LZO]) {
    try {
      const out = await decompressChunk(src, f, total, le);
      if (new DataView(out.buffer, out.byteOffset, 4).getUint32(0, le) === UE3_MAGIC) return out;
    } catch (e) { last = e; }
  }
  throw new Error(`UE3: не удалось распаковать пакет, сжатый целиком (${last instanceof Error ? last.message : String(last)})`);
}

/**
 * Decompressed chunks of all packages share one budget (a game folder or a disc image opens hundreds of packages,
 * a level reads from dozens): the oldest chunks are dropped and decompressed again when needed.
 */
class ChunkLru {
  private q: Array<{ pkg: UPackage3; i: number; c: Promise<Uint8Array>; size: number }> = [];
  private head = 0;
  total = 0;
  constructor(public budget: number) {}
  push(pkg: UPackage3, i: number, c: Promise<Uint8Array>, size: number): void {
    this.q.push({ pkg, i, c, size }); this.total += size;
    while (this.total > this.budget && this.head < this.q.length - 1) {
      const o = this.q[this.head++]!;
      this.total -= o.size;
      o.pkg.dropChunk(o.i, o.c);
    }
    if (this.head > 4096) { this.q = this.q.slice(this.head); this.head = 0; }
  }
}
/** Budget of decompressed package chunks, bytes. */
export const chunkLru = new ChunkLru(384 << 20);

export class UPackage3 {
  ver = 0; lic = 0; flags = 0;
  /** Byte order of the package (false: Xbox 360 / PS3). */
  le = true;
  names: string[] = [];
  imports: Import3[] = [];
  exports: Export3[] = [];
  compression = 0;
  private chunks: Chunk[] = [];
  private cache = new Map<number, Promise<Uint8Array>>();
  constructor(public fileName: string, private readFile: RangeReader, private fileSize: number) {}

  static async open(read: RangeReader, size: number, fileName = ''): Promise<UPackage3> {
    let head = await read(0, Math.min(size, 65536));
    let dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
    if (head.length < 64) throw new Error(`${fileName || 'Файл'}: не пакет Unreal`);
    const le = dv.getUint32(0, true) === UE3_MAGIC;
    if (!le && dv.getUint32(0, false) !== UE3_MAGIC) throw new Error(`${fileName || 'Файл'}: не пакет Unreal (нет сигнатуры 0x9E2A83C1)`);
    // compressed as a whole: the file starts with a chunk header (block size 0x20000 where the version would be)
    if (dv.getUint32(4, le) === 0x20000 && dv.getInt32(12, le) > 0) {
      const data = await decompressWholeFile(await read(0, size), le);
      read = async (s, e) => data.subarray(s, e);
      size = data.length;
      head = data.subarray(0, Math.min(size, 65536));
      dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
    }
    const p = new UPackage3(fileName, read, size);
    p.le = le;
    const headers = dv.getInt32(8, le);
    if (headers > head.length && headers <= size) head = await read(0, Math.min(size, headers + 1024));
    const r = new Reader3(head, undefined, le);
    r.u32();
    { const v = r.u32(); p.ver = v & 0xffff; p.lic = v >>> 16; }
    if (p.ver < 300 || p.ver > 900) throw new Error(`${fileName}: версия пакета ${p.ver} — поддерживается Unreal Engine 3`);
    r.i32(); r.str();
    p.flags = r.u32();
    const nn = r.i32(), no = r.i32(), en = r.i32(), eo = r.i32(), inn = r.i32(), io = r.i32();
    if (p.ver >= 415) r.i32();
    // cross-level references (ImportExportGuidsOffset, ImportGuidsCount, ExportGuidsCount) and the thumbnail table
    if (p.ver >= 623) r.skip(12);
    if (p.ver >= 584) r.i32();
    r.skip(16);
    r.arr((x) => { x.i32(); x.i32(); if (p.ver >= 322) x.i32(); }, 100000);
    r.i32(); r.i32();
    p.compression = r.u32();
    p.chunks = r.arr((x) => ({ uOff: x.i32(), uSize: x.i32(), cOff: x.i32(), cSize: x.i32() }), 100000);
    // tables: from the start of the names to the end of the export table (rough bound, extended if needed)
    const t0 = Math.min(no, io, eo), t1 = Math.max(no, io, eo);
    let end = Math.min(p.streamSize, t1 + Math.max(65536, en * 64, inn * 40, nn * 48));
    let tab = await p.readStream(t0, end);
    for (let k = 0; ; k++) {
      try { p.parseTables(tab, t0, nn, no, en, eo, inn, io); break; }
      catch (e) { if (end >= p.streamSize || k > 6) throw e; end = Math.min(p.streamSize, t0 + (end - t0) * 4); tab = await p.readStream(t0, end); }
    }
    return p;
  }

  static fromBytes(data: Uint8Array, fileName = ''): Promise<UPackage3> {
    return UPackage3.open(async (s, e) => data.subarray(s, e), data.length, fileName);
  }

  /** Size of the uncompressed stream. */
  get streamSize(): number {
    if (!this.chunks.length) return this.fileSize;
    const last = this.chunks[this.chunks.length - 1]!;
    return Math.max(this.fileSize, last.uOff + last.uSize);
  }

  private chunkData(i: number): Promise<Uint8Array> {
    let c = this.cache.get(i);
    if (!c) {
      const ch = this.chunks[i]!;
      c = this.readFile(ch.cOff, ch.cOff + ch.cSize).then((src) => decompressChunk(src, this.compression, ch.uSize, this.le));
      this.cache.set(i, c);
      chunkLru.push(this, i, c, ch.uSize);
      // a failed read is not remembered: the next request reads the chunk again
      c.catch(() => { if (this.cache.get(i) === c) this.cache.delete(i); });
    }
    return c;
  }

  /** Forget one cached chunk (if it is still that promise). */
  dropChunk(i: number, c: Promise<Uint8Array>): void { if (this.cache.get(i) === c) this.cache.delete(i); }

  /** Drop the decompressed chunks (a level that has been assembled: the next reads decompress again). */
  releaseCache(): void { this.cache.clear(); }

  /** Bytes [start, end) of the package stream (decompressed when the package is compressed). */
  async readStream(start: number, end: number): Promise<Uint8Array> {
    if (!this.chunks.length) return this.readFile(start, Math.min(end, this.fileSize));
    const out = new Uint8Array(Math.max(0, end - start));
    // the summary before the first chunk is stored as is
    const first = this.chunks[0]!.uOff;
    if (start < first) out.set(await this.readFile(start, Math.min(end, first)), 0);
    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i]!, a = Math.max(start, ch.uOff), b = Math.min(end, ch.uOff + ch.uSize);
      if (a >= b) continue;
      const d = await this.chunkData(i);
      out.set(d.subarray(a - ch.uOff, b - ch.uOff), a - start);
    }
    return out;
  }

  private parseTables(tab: Uint8Array, base: number, nn: number, no: number, en: number, eo: number, inn: number, io: number): void {
    const r = new Reader3(tab, this);
    r.pos = no - base;
    this.names = [];
    for (let i = 0; i < nn; i++) { this.names.push(r.str()); r.u32(); r.u32(); }
    r.pos = io - base;
    this.imports = [];
    for (let i = 0; i < inn; i++) this.imports.push({ classPackage: r.fname(), className: r.fname(), outer: r.i32(), name: r.fname() });
    r.pos = eo - base;
    this.exports = [];
    for (let i = 0; i < en; i++) {
      const classIndex = r.i32(), superIndex = r.i32(), outer = r.i32(), name = r.fname(), archetype = this.ver >= 220 ? r.i32() : 0;
      // ObjectFlags is a u64: on big-endian platforms its high dword comes first
      let flags = r.u32(), flagsHi = this.ver >= 195 ? r.u32() : 0;
      if (!this.le && this.ver >= 195) [flags, flagsHi] = [flagsHi, flags];
      const size = r.i32(), offset = size || this.ver >= 249 ? r.i32() : 0;
      if (this.ver < 543) { const n = r.i32(); r.skip(n * 12); }
      if (this.ver >= 247) r.u32();
      if (this.ver >= 322) { const n = r.i32(); r.skip(n * 4); r.skip(16); }
      if (this.ver >= 475) r.u32();
      this.exports.push({ classIndex, superIndex, outer, name, archetype, flags, flagsHi, size, offset, className: '' });
    }
    for (const e of this.exports) e.className = e.classIndex === 0 ? 'Class' : this.objName(e.classIndex);
  }

  objName(ref: number): string { return ref > 0 ? this.exports[ref - 1]?.name ?? '' : ref < 0 ? this.imports[-ref - 1]?.name ?? '' : ''; }
  objClass(ref: number): string { return ref > 0 ? this.exports[ref - 1]?.className ?? '' : ref < 0 ? this.imports[-ref - 1]?.className ?? '' : ''; }
  /** Object path: Package.Group.Name (exports without the own package). */
  objPath(ref: number): string {
    const parts: string[] = [];
    for (let k = 0; ref && k < 32; k++) {
      if (ref > 0) { const e = this.exports[ref - 1]; if (!e) break; parts.unshift(e.name); ref = e.outer; }
      else { const im = this.imports[-ref - 1]; if (!im) break; parts.unshift(im.name); ref = im.outer; }
    }
    return parts.join('.');
  }
  /** Raw bytes of the file itself (bulk data stored "in a separate file" points at file offsets of the package that owns it). */
  readRaw(start: number, end: number): Promise<Uint8Array> { return this.readFile(start, Math.min(end, this.fileSize)); }
  /** Name of the outermost package of an export (cooked packages keep objects of other packages under Package exports). */
  outermost(ref: number): string {
    let name = '';
    for (let k = 0; ref > 0 && k < 32; k++) { const e = this.exports[ref - 1]; if (!e) break; if (e.className === 'Package') name = e.name; ref = e.outer; }
    return name;
  }
  async reader(e: Export3): Promise<Reader3> { return new Reader3(e.size > 0 ? await this.readStream(e.offset, e.offset + e.size) : new Uint8Array(0), this); }
}

// ---------- properties ----------
/** le: byte order of raw (struct values are read from it: Vector, Rotator, Matrix…). */
export interface Prop3 { name: string; type: string; index: number; size: number; struct?: string; value: unknown; raw: Uint8Array; le?: boolean }

/**
 * Tagged properties up to "None": Name, Type (FName), DataSize, ArrayIndex; StructProperty adds the struct name,
 * BoolProperty an i32 value (before version 673). Values: numbers, names, object references, or raw bytes.
 */
export function readProps3(r: Reader3): Map<string, Prop3> {
  const out = new Map<string, Prop3>();
  for (let guard = 0; guard < 4096; guard++) {
    const name = r.fname();
    if (name === 'None') break;
    const type = r.fname(), size = r.i32(), index = r.i32();
    let struct: string | undefined, value: unknown;
    if (type === 'StructProperty') struct = r.fname();
    else if (type === 'ByteProperty' && r.pkg && r.pkg.ver >= 633) struct = r.fname(); // enum name
    if (type === 'BoolProperty') { value = (r.pkg && r.pkg.ver < 673 ? r.i32() : r.u8v()) !== 0; out.set(index ? `${name}[${index}]` : name, { name, type, index, size, value, raw: new Uint8Array(0) }); continue; }
    const raw = r.bytes(size), dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    switch (type) {
      case 'IntProperty': case 'ObjectProperty': case 'ComponentProperty': case 'ClassProperty': case 'InterfaceProperty': value = size >= 4 ? dv.getInt32(0, r.le) : 0; break;
      case 'FloatProperty': value = size >= 4 ? dv.getFloat32(0, r.le) : 0; break;
      case 'ByteProperty': value = size === 1 ? raw[0] : size >= 8 ? new Reader3(raw, r.pkg).fname() : raw[0]; break;
      case 'NameProperty': value = size >= 8 ? new Reader3(raw, r.pkg).fname() : ''; break;
      case 'StrProperty': value = new Reader3(raw, r.pkg).str(); break;
      default: value = raw;
    }
    out.set(index ? `${name}[${index}]` : name, { name, type, index, size, struct, value, raw, ...(r.le ? {} : { le: false }) });
  }
  return out;
}

export const propNum3 = (p: Map<string, Prop3>, k: string, def = 0): number => { const v = p.get(k)?.value; return typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : def; };
export const propObj3 = (p: Map<string, Prop3>, k: string): number => { const v = p.get(k); return v && (v.type === 'ObjectProperty' || v.type === 'ComponentProperty') ? (v.value as number) : 0; };

/** Component classes (subobjects of actors and of particle systems): their header has the template owner first. */
export const isComponentClass = (cls: string): boolean => /Component$/.test(cls) || cls.startsWith('Distribution');

/**
 * UObject header: [RF_HasStack (actors): state frame — Node, StateNode, ProbeMask u64, 8 more bytes, Offset if Node],
 * [components: TemplateOwnerClass, TemplateName for templates (archetypes and objects of class defaults)],
 * NetIndex (322+), then the properties (classes have none).
 */
export function objectBody(r: Reader3, e: Export3): Map<string, Prop3> {
  const pkg = r.pkg;
  if (e.flagsHi & 0x02000000) {
    // FStateFrame: Node, StateNode, ProbeMask (u64), LatentAction, StateStack, Offset (if Node). UT3 (512): latent action and
    // stack count as two i32; Silent Hill: Downpour (Xbox 360, 756): LatentAction u16 and no stack.
    const node = r.i32(); r.i32();
    if (pkg && !pkg.le && pkg.ver >= 700) r.skip(10); else r.skip(16);
    if (node) r.i32();
  }
  if (isComponentClass(e.className)) {
    r.i32();
    const template = (e.flagsHi & 0x4) !== 0 || (pkg ? pkg.objName(e.outer).startsWith('Default__') : false) || e.name.startsWith('Default__');
    if (template) r.skip(8);
  }
  if (pkg && pkg.ver >= 322) r.i32();
  if (e.className === 'Class') return new Map();
  return readProps3(r);
}

/** Skip byte bulk data (header and inline payload). */
/** Bulk data flags: compressed with zlib (0x02), LZO (0x10), LZX (0x80, Xbox 360). */
export const BULK_COMPRESSED = 0x02 | 0x10 | 0x80;
export const bulkCompression = (flags: number): number => (flags & 0x80 ? COMPRESS_LZX : flags & 0x10 ? COMPRESS_LZO : COMPRESS_ZLIB);

export function skipBulk(r: Reader3): void {
  const flags = r.u32(); r.i32();
  const sizeOnDisk = r.i32(); r.i32();
  if (!(flags & 0x01) && !(flags & 0x20) && sizeOnDisk > 0) r.skip(sizeOnDisk);
}

/** Byte bulk data (UE3): flags, element count, size on disk, offset in file; inline data unless stored elsewhere. */
export async function readBulk(r: Reader3): Promise<Uint8Array | null> {
  const flags = r.u32(), count = r.i32(), sizeOnDisk = r.i32();
  r.i32();
  if (flags & 0x01 || flags & 0x20 || count <= 0) { if (!(flags & 0x01) && sizeOnDisk > 0 && !(flags & 0x20)) r.skip(sizeOnDisk); return null; }
  const data = r.bytes(sizeOnDisk);
  if (flags & BULK_COMPRESSED) return decompressChunk(data, bulkCompression(flags), count, r.le);
  return data;
}
