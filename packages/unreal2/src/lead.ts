// Splinter Cell: Conviction (Ubisoft LEAD engine, a UE2.5 branch): src/system/UMDS/*.umd containers.
//   EPCK container: "EPCK", u32 page size, u32 unpacked size, u32 directory offset, u8 flags (0x80: compressed page table,
//   0x30: CRCs), then u32 table skip, u32 table size, u32 packed table size and the page table (zlib if packed): compact page
//   count, per page a compact packed size (0 = stored) and a flag (1 zlib, 2 Xbox 360 LZX / XMemCompress). Pages follow it.
//   The unpacked stream: an FString tag, the directory (i32 id, short name, path, compact size) and chunk lists
//   (i32 id, [compact offset in the file, compact offset in the data, compact size]); the data starts at the next 128 KB
//   boundary and is XORed with 0xB7.
// The packages are sparse: every container holds only the pieces its level needs (headers of the shared packages are in
// Conviction.umd), so a package is assembled from all opened containers.
// Objects: package tables as in UE2 (u32 names in the tables); meshes are LeadMesh objects (`<StaticMesh>_l3d`) stored as
// tagged records: u32 size, u32 name hash, u32 kind, u32 type hash, value (kind 5: nested records; 0x12: u32 count and
// [u32 size, records] items).
import { readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { xmemDecompress } from './lzx';
import { UPackage, UReader } from './ue2pkg';

export const EPCK_MAGIC = 0x4b435045;
export const isEpck = (h: Uint8Array): boolean => h.length >= 4 && h[0] === 0x45 && h[1] === 0x50 && h[2] === 0x43 && h[3] === 0x4b;

interface Page { pos: number; size: number; flag: number }

/** Paged access to the unpacked stream of an EPCK container. */
/** Unpacked pages of all containers, least recently used first; bounded by the unpacked size. */
const pageCache = new Map<string, { p: Promise<Uint8Array>; size: number }>();
let cachedBytes = 0;
const CACHE_LIMIT = 256 << 20;
let epckSeq = 0;

export class Epck {
  private readonly id = ++epckSeq;
  private constructor(readonly file: Blob, readonly pageSize: number, readonly size: number, private readonly pages: Page[]) {}

  static async open(file: Blob): Promise<Epck> {
    const h = await readRange(file, 0, Math.min(file.size, 29));
    if (!isEpck(h) || h.length < 29) throw new Error('Не контейнер EPCK Splinter Cell: Conviction');
    const dv = new DataView(h.buffer, h.byteOffset, h.byteLength);
    const pageSize = dv.getUint32(4, true), size = dv.getUint32(8, true), flags = h[16]!;
    if (!(flags & 0x80)) throw new Error('EPCK: несжатая таблица страниц не поддерживается');
    if (pageSize < 4096 || pageSize > 1 << 24) throw new Error(`EPCK: размер страницы ${pageSize}`);
    const skip = dv.getUint32(17, true), tu = dv.getUint32(21, true), tc = dv.getUint32(25, true);
    let table = await readRange(file, 29, 29 + (tc || tu));
    if (tc) table = await (await import('@gmvjs/core/codecs/zlib')).inflateZlib(table);
    const r = new UReader(table), n = r.idx(), want = Math.ceil(size / pageSize);
    if (n !== want) throw new Error(`EPCK: ${n} страниц вместо ${want}`);
    const pages: Page[] = [];
    let pos = 29 + skip, rest = size;
    for (let i = 0; i < n; i++) {
      let cs = r.idx(); const flag = r.u8v();
      if (flags & 0x30) r.bytes(8);
      if (!cs) cs = Math.min(rest, pageSize);
      pages.push({ pos, size: cs, flag });
      pos += cs; rest -= pageSize;
    }
    if (pos > file.size) throw new Error('EPCK: страницы за концом файла');
    return new Epck(file, pageSize, size, pages);
  }

  private page(i: number): Promise<Uint8Array> {
    const key = `${this.id}:${i}`, hit = pageCache.get(key);
    if (hit) { pageCache.delete(key); pageCache.set(key, hit); return hit.p; }
    const pg = this.pages[i]!, out = Math.min(this.pageSize, this.size - i * this.pageSize);
    const p = (async () => {
      const raw = await readRange(this.file, pg.pos, pg.pos + pg.size);
      if (!pg.flag) return raw;
      if (pg.flag & 1) return (await import('@gmvjs/core/codecs/zlib')).inflateZlib(raw);
      return xmemDecompress(raw, 0, raw.length, out);
    })();
    pageCache.set(key, { p, size: out });
    cachedBytes += out;
    p.catch(() => { if (pageCache.delete(key)) cachedBytes -= out; });
    for (const [k, v] of pageCache) { if (cachedBytes <= CACHE_LIMIT) break; pageCache.delete(k); cachedBytes -= v.size; }
    return p;
  }

  /** Bytes [s, e) of the unpacked stream. */
  async read(s: number, e: number): Promise<Uint8Array> {
    e = Math.min(e, this.size);
    const out = new Uint8Array(Math.max(0, e - s));
    for (let o = s; o < e;) {
      const i = Math.floor(o / this.pageSize), base = i * this.pageSize, pg = await this.page(i);
      const n = Math.min(e, base + this.pageSize) - o;
      out.set(pg.subarray(o - base, o - base + n), o - s);
      o += n;
    }
    return out;
  }
}

export interface LeadChunk { orig: number; packed: number; size: number }
export interface LeadFile { id: number; name: string; size: number; chunks: LeadChunk[] }
export interface LeadUmd { file: BlobFile; epck: Epck; tag: string; files: LeadFile[]; dataStart: number }

/** Directory of an EPCK .umd (read from the start of the unpacked stream). */
export async function readLeadUmd(file: BlobFile): Promise<LeadUmd> {
  const epck = await Epck.open(file);
  for (let n = Math.min(epck.size, 1 << 18); ; n = Math.min(epck.size, n * 2)) {
    try {
      const r = new UReader(await epck.read(0, n));
      const tag = r.str(), files: LeadFile[] = [], byId = new Map<number, LeadFile>();
      const nd = r.idx();
      if (nd < 0 || nd > 1 << 20) throw new Error(`EPCK: ${nd} файлов в каталоге`);
      for (let i = 0; i < nd; i++) {
        const id = r.i32(); r.str(); const name = r.str().replace(/\\/g, '/'), size = r.idx();
        const f: LeadFile = { id, name, size, chunks: [] };
        files.push(f); byId.set(id, f);
      }
      const nl = r.idx();
      for (let i = 0; i < nl; i++) {
        const f = byId.get(r.i32()), k = r.idx();
        for (let j = 0; j < k; j++) { const c = { orig: r.idx(), packed: r.idx(), size: r.idx() }; f?.chunks.push(c); }
      }
      const dataStart = Math.ceil(r.pos / 0x20000) * 0x20000;
      for (const f of files) f.chunks.sort((a, b) => a.orig - b.orig);
      return { file, epck, tag, files, dataStart };
    } catch (e) {
      if (n >= epck.size || !(e instanceof RangeError || /за концом|need|границ/i.test(String(e)))) throw e;
    }
  }
}

// ---------- files assembled from all opened containers ----------
interface Source { umd: LeadUmd; chunks: LeadChunk[] }
interface VirtualFile { name: string; size: number; sources: Source[]; owner: LeadUmd | null }
const vfiles = new Map<string, VirtualFile>();
const umds = new Map<Blob, Promise<LeadUmd>>();

function register(umd: LeadUmd): void {
  for (const f of umd.files) {
    if (!f.chunks.length) continue;
    const key = f.name.toLowerCase();
    let v = vfiles.get(key);
    if (!v) { v = { name: f.name, size: f.size, sources: [], owner: null }; vfiles.set(key, v); }
    v.sources.push({ umd, chunks: f.chunks });
    if (!v.owner && f.chunks[0]!.orig === 0) v.owner = umd;
  }
}

/** Open (once) and register a container. */
function leadUmd(file: BlobFile): Promise<LeadUmd> {
  let p = umds.get(file);
  if (!p) { p = readLeadUmd(file).then((u) => { register(u); return u; }); umds.set(file, p); p.catch(() => umds.delete(file)); }
  return p;
}

/** Bytes [s, e) of an assembled file (pieces missing from the opened containers are zeros). */
export async function readVirtual(v: { sources: Source[] }, s: number, e: number): Promise<Uint8Array> {
  const out = new Uint8Array(Math.max(0, e - s));
  for (const src of v.sources) {
    for (const c of src.chunks) {
      const lo = Math.max(s, c.orig), hi = Math.min(e, c.orig + c.size);
      if (hi <= lo) continue;
      const at = src.umd.dataStart + c.packed + (lo - c.orig);
      const d = await src.umd.epck.read(at, at + (hi - lo));
      for (let i = 0; i < d.length; i++) out[lo - s + i] = d[i]! ^ 0xb7;
    }
  }
  return out;
}

/** True if every byte of [s, e) is in the opened containers. */
export function coveredVirtual(v: { sources: Source[] }, s: number, e: number): boolean {
  const iv: Array<[number, number]> = [];
  for (const src of v.sources) for (const c of src.chunks) if (c.orig < e && c.orig + c.size > s) iv.push([c.orig, c.orig + c.size]);
  iv.sort((a, b) => a[0] - b[0]);
  let at = s;
  for (const [a, b] of iv) { if (a > at) return false; if (b > at) at = b; if (at >= e) return true; }
  return at >= e;
}

/** Package of the assembled file. */
export async function openLeadPackage(v: VirtualFile): Promise<UPackage> {
  return UPackage.open((s, e) => readVirtual(v, s, Math.min(e, v.size)), v.size, v.name.slice(v.name.lastIndexOf('/') + 1), { lead: true });
}

// ---------- tagged records ----------
export interface LeadRec { name: number; kind: number; type: number; off: number; size: number; children?: LeadRec[]; items?: LeadRec[][] }

export function leadRecords(u8: Uint8Array, s: number, e: number, depth = 0): LeadRec[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out: LeadRec[] = [];
  if (depth > 16) throw new Error('LEAD: слишком глубокая вложенность записей');
  let o = s;
  while (o + 16 <= e) {
    const size = dv.getUint32(o, true), name = dv.getUint32(o + 4, true), kind = dv.getUint32(o + 8, true), type = dv.getUint32(o + 12, true);
    o += 16;
    if (o + size > e) throw new Error(`LEAD: запись за границей объекта @${o - 16}`);
    const rec: LeadRec = { name, kind, type, off: o, size };
    if (kind === 5) rec.children = leadRecords(u8, o, o + size, depth + 1);
    else if (kind === 0x12) {
      const n = dv.getUint32(o, true);
      if (n > 1 << 20) throw new Error(`LEAD: массив из ${n} элементов`);
      rec.items = [];
      let p = o + 4;
      for (let i = 0; i < n; i++) {
        const es = dv.getUint32(p, true); p += 4;
        if (p + es > o + size) throw new Error('LEAD: элемент массива за границей записи');
        rec.items.push(leadRecords(u8, p, p + es, depth + 1)); p += es;
      }
    }
    out.push(rec);
    o += size;
  }
  return out;
}

/** The records of a LEAD object: after the (empty) property list, a u32 with the size of the rest. */
export function leadObjectRecords(u8: Uint8Array): LeadRec[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let err: unknown = null;
  for (let o = 0; o + 4 <= Math.min(u8.length, 256); o++) {
    if (dv.getUint32(o, true) !== u8.length - o - 4 || o + 4 >= u8.length) continue;
    try { return leadRecords(u8, o + 4, u8.length); } catch (e) { err ??= e; } // a coincidence in the properties: the next match
  }
  throw err ?? new Error('LEAD: не найдено начало записей объекта');
}

// name hashes of LeadMesh fields
const H_SECTIONS = 0xfd05cc84, H_VB = 0x41b23fd3, H_IB = 0xa3e27d55, H_COUNT = 0x5aeaa45a, H_ICOUNT = 0xc0f5878a, H_STRIDE = 0xd7fe4b2b, H_DATA = 0x8f90d70b;

export interface LeadSection { verts: Float32Array; normals: Float32Array | null; uvs: Float32Array; indices: Uint32Array }

/** LeadMesh: sections, each with its vertex buffer (position, UV as int16 / 2048, biased-byte normal) and 16-bit triangle list. */
export function parseLeadMesh(u8: Uint8Array): LeadSection[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), recs = leadObjectRecords(u8);
  const u32 = (r: LeadRec | undefined): number => (r && r.size >= 4 ? dv.getUint32(r.off, true) : 0);
  const find = (rs: LeadRec[] | undefined, h: number) => rs?.find((r) => r.name === h);
  const arr = find(recs, H_SECTIONS) ?? recs.find((r) => r.kind === 0x12);
  if (!arr?.items) throw new Error('LeadMesh: нет секций');
  const out: LeadSection[] = [];
  for (const it of arr.items) {
    const vb = find(it, H_VB)?.children, ib = find(it, H_IB)?.children;
    if (!vb || !ib) continue;
    const n = u32(find(vb, H_COUNT)), stride = u32(find(vb, H_STRIDE)), vd = find(vb, H_DATA);
    const ni = u32(find(ib, H_ICOUNT)), is = u32(find(ib, H_STRIDE)) || 2, id = find(ib, H_DATA);
    if (!vd || !id || stride < 12 || vd.size < n * stride || id.size < ni * is) throw new Error('LeadMesh: неверный буфер вершин или индексов');
    const verts = new Float32Array(n * 3), uvs = new Float32Array(n * 2), normals = stride >= 32 ? new Float32Array(n * 3) : null;
    const nb = (b: number) => (b - 128) / 127;
    for (let i = 0; i < n; i++) {
      const o = vd.off + i * stride;
      verts[i * 3] = dv.getFloat32(o, true); verts[i * 3 + 1] = dv.getFloat32(o + 4, true); verts[i * 3 + 2] = dv.getFloat32(o + 8, true);
      if (stride >= 20) { uvs[i * 2] = dv.getInt16(o + 16, true) / 2048; uvs[i * 2 + 1] = dv.getInt16(o + 18, true) / 2048; }
      if (normals) { normals[i * 3] = nb(u8[o + 20]!); normals[i * 3 + 1] = nb(u8[o + 21]!); normals[i * 3 + 2] = nb(u8[o + 22]!); }
    }
    const indices = new Uint32Array(ni);
    for (let i = 0; i < ni; i++) indices[i] = is === 4 ? dv.getUint32(id.off + i * 4, true) : dv.getUint16(id.off + i * 2, true);
    out.push({ verts, normals, uvs, indices });
  }
  return out;
}

// ---------- archive ----------
interface LeadEntry extends ArchiveEntry { inner?: Archive; e?: ArchiveEntry; map?: VirtualFile }

/**
 * A Conviction .umd as one archive: the objects of the packages whose header is in this container (the shared ones are
 * in Conviction.umd), listing only the meshes whose data is in the opened containers. All .umd of the selection are
 * registered first, so the pieces of a package are found in every one of them.
 */
export async function openLeadUmd(file: BlobFile, siblings: readonly BlobFile[] = []): Promise<Archive> {
  const { createArchive } = await import('@gmvjs/core/archives/common');
  const { packageArchive } = await import('./ue2archive');
  const others = siblings.filter((f) => f !== file && /\.umd$/i.test(f.name));
  // the shared container first: it holds the headers of most packages
  others.sort((a, b) => +!/^conviction\.umd$/i.test(a.name) - +!/^conviction\.umd$/i.test(b.name));
  for (const f of others) {
    try { const h = await readRange(f, 0, 4); if (isEpck(h)) await leadUmd(f); } catch { /* not ours */ }
  }
  const umd = await leadUmd(file);
  const entries: LeadEntry[] = [];
  for (const f of umd.files) {
    const v = vfiles.get(f.name.toLowerCase());
    if (!v || v.owner !== umd) continue;
    // a level: the whole map package (read by the ue2-map format)
    if (/\.unr$/i.test(f.name)) { if (coveredVirtual(v, 0, Math.min(v.size, 64))) entries.push({ path: v.name.toLowerCase(), size: v.size, map: v }); continue; }
    if (!/\.usx$/i.test(f.name)) continue;
    let pkg: UPackage;
    try { pkg = await openLeadPackage(v); } catch { continue; }
    const byName = new Map<string, number>();
    pkg.exports.forEach((e, i) => { if (e.className === 'LeadMesh') byName.set(e.name.toLowerCase(), i); });
    const inner = packageArchive(pkg, v.name, (e, _i, kind) => {
      if (kind !== 'sm') return false;
      const l = byName.get(`${e.name.toLowerCase()}_l3d`);
      const le = l === undefined ? null : pkg.exports[l]!;
      return !!le && le.size > 0 && coveredVirtual(v, le.offset, le.offset + le.size);
    });
    for (const e of inner.entries) entries.push({ path: e.path, size: e.size, inner, e });
  }
  const arch = createArchive<LeadEntry>({
    name: file.name, kind: 'umd', version: 2, entries,
    read: (e) => (e.map ? readVirtual(e.map, 0, e.map.size) : e.inner!.read(e.e!)),
  });
  const own = arch.fileOf.bind(arch);
  arch.fileOf = (e) => { const x = e as LeadEntry; return x.inner ? x.inner.fileOf(x.e!) : own(e); };
  return arch;
}
