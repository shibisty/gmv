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
import { xmemDecompress } from '@gmvjs/codecs';
import { UPackage, UReader, type UExport } from './ue2pkg';

export const EPCK_MAGIC = 0x4b435045;
export const isEpck = (h: Uint8Array): boolean => h.length >= 4 && h[0] === 0x45 && h[1] === 0x50 && h[2] === 0x43 && h[3] === 0x4b;
/**
 * An uncompressed container (Blacklist PEC-Main.umd / PEC-ADV.umd): the stream itself, starting with the build tag
 * FString (compact length, "SC6_pcbranch…", null).
 */
export const isPlainLeadUmd = (h: Uint8Array): boolean => {
  const n = h[0] ?? 0;
  if (n < 5 || n > 63 || h.length <= n || h[n] !== 0) return false;
  for (let i = 1; i < n; i++) if (h[i]! < 0x20 || h[i]! > 0x7e) return false;
  return true;
};
/** EPCK or an uncompressed LEAD container. */
export const isLeadContainer = (h: Uint8Array): boolean => isEpck(h) || isPlainLeadUmd(h);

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
    const h = await readRange(file, 0, Math.min(file.size, 64));
    if (isPlainLeadUmd(h)) {
      // stored as is: pages are plain slices of the file
      const pageSize = 1 << 20, pages: Page[] = [];
      for (let pos = 0; pos < file.size; pos += pageSize) pages.push({ pos, size: Math.min(pageSize, file.size - pos), flag: 0 });
      return new Epck(file, pageSize, file.size, pages);
    }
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
export interface LeadUmd { file: BlobFile; epck: Epck; tag: string; files: LeadFile[]; dataStart: number; /** byte key of the file data (Conviction 0xB7, Blacklist none) */ xor: number }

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
      // chunks stay in directory order: Blacklist containers are write logs — a later chunk overwrites an earlier one
      // (a map's header and tables are written over placeholders), so they are applied in this order
      const umd: LeadUmd = { file, epck, tag, files, dataStart, xor: 0xb7 };
      // the key: the first package whose head is here starts with the UE magic, plain or XORed
      const pk = files.find((f) => /\.(u|usx|ukx|utx|unr|ulx)$/i.test(f.name) && f.chunks.some((c) => c.orig === 0));
      if (pk) { const at = dataStart + pk.chunks.filter((c) => c.orig === 0).pop()!.packed, h = await epck.read(at, at + 4); if (h[0] === 0xc1 && h[1] === 0x83 && h[2] === 0x2a && h[3] === 0x9e) umd.xor = 0; }
      return umd;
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
    if (!v.owner && f.chunks.some((c) => c.orig === 0)) v.owner = umd;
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
      for (let i = 0; i < d.length; i++) out[lo - s + i] = d[i]! ^ src.umd.xor;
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
    // the low 4 bits give the shape: 0 / 5 nested records, 2 an array of record lists, else a value
    const k = kind & 15;
    if (k === 0 || k === 5) rec.children = leadRecords(u8, o, o + size, depth + 1);
    else if (k === 2) {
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
  // the records start with the record 0xf4bf0eaa (value size 1, kind 8) in every object seen, usually after a u32 size;
  // they run to the end of the object or stop a few bytes short of it (character meshes keep 4 more bytes; a few PEC
  // meshes have no size before the records)
  for (let o = 0; o + 16 <= Math.min(u8.length, 256); o++) {
    if (dv.getUint32(o, true) !== 1 || dv.getUint32(o + 4, true) !== 0xf4bf0eaa) continue;
    const size = o >= 4 ? dv.getUint32(o - 4, true) : 0, ends = o + size <= u8.length && size >= 16 ? [o + size] : [];
    for (const tail of [4, 0, 8, 12, 16]) ends.push(u8.length - tail);
    for (const end of ends) { try { const r = leadRecords(u8, o, end); if (r.length) return r; } catch (e) { err ??= e; } }
  }
  // otherwise: a u32 size whose records end at (or just before) the end of the object
  for (let o = 0; o + 4 <= Math.min(u8.length, 256); o++) {
    const size = dv.getUint32(o, true), end = o + 4 + size;
    if (size < 16 || end > u8.length || u8.length - end > 16) continue;
    try { return leadRecords(u8, o + 4, end); } catch (e) { err ??= e; } // a coincidence in the properties: the next match
  }
  throw err ?? new Error('LEAD: не найдено начало записей объекта');
}

// name hashes of LeadMesh fields
const H_MATERIAL = 0xf325ecdb, H_BONEMAP = 0xe1a5c2d9, H_SECTIONS = 0xfd05cc84, H_VB = 0x41b23fd3, H_IB = 0xa3e27d55, H_COUNT = 0x5aeaa45a, H_ICOUNT = 0xc0f5878a, H_STRIDE = 0xd7fe4b2b, H_DATA = 0x8f90d70b;

/** Texture coordinates: int16 at bytes 12–15 of a vertex (bytes 16–19: the AO / lightmap UV, / 2048). */
export const LEAD_UV = 2048;

export interface LeadSection {
  verts: Float32Array; normals: Float32Array | null; uvs: Float32Array; indices: Uint32Array;
  /** Material number (into the mesh's material list). */
  material: number;
  /** Skinned sections (40-byte vertices): 4 skeleton bone numbers (through the section's bone map) and weights per vertex. */
  bones?: Uint16Array; weights?: Float32Array;
}

/** LeadMesh: sections, each with its vertex buffer (position, UV as int16 / 2048, biased-byte normal) and 16-bit triangle list. */
export function parseLeadMesh(u8: Uint8Array): LeadSection[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), recs = leadObjectRecords(u8);
  const u32 = (r: LeadRec | undefined): number => (r && r.size >= 4 ? dv.getUint32(r.off, true) : 0);
  const find = (rs: LeadRec[] | undefined, h: number) => rs?.find((r) => r.name === h);
  const arr = find(recs, H_SECTIONS) ?? recs.find((r) => r.items);
  if (!arr?.items) throw new Error('LeadMesh: нет секций');
  const out: LeadSection[] = [];
  for (const it of arr.items) {
    const vb = find(it, H_VB)?.children, ib = find(it, H_IB)?.children;
    if (!vb || !ib) continue;
    const n = u32(find(vb, H_COUNT)), stride = u32(find(vb, H_STRIDE)), vd = find(vb, H_DATA);
    const ni = u32(find(ib, H_ICOUNT)), is = u32(find(ib, H_STRIDE)) || 2, id = find(ib, H_DATA);
    if (!vd || !id || stride < 12 || vd.size < n * stride || id.size < ni * is) throw new Error('LeadMesh: неверный буфер вершин или индексов');
    // 32 bytes: position, UV, AO UV, tangent, binormal, normal; 40 bytes (skinned): position, 4 bone slots, 4 weights, then the same
    // the normal is the last 4 bytes, stored as B, G, R (z, y, x) biased bytes (checked against the triangles' facing)
    const skinned = stride === 40, uvAt = skinned ? 20 : 12, nAt = stride - 4;
    const verts = new Float32Array(n * 3), uvs = new Float32Array(n * 2), normals = stride >= 32 ? new Float32Array(n * 3) : null;
    const nb = (b: number) => (b - 128) / 127;
    let bones: Uint16Array | undefined, weights: Float32Array | undefined, map: number[] = [];
    if (skinned) {
      const bm = find(it, H_BONEMAP);
      if (bm && bm.size >= 4) { const k = dv.getUint32(bm.off, true); for (let i = 0; i < k && 4 + i * 4 < bm.size; i++) map.push(dv.getUint32(bm.off + 4 + i * 4, true)); }
      bones = new Uint16Array(n * 4); weights = new Float32Array(n * 4);
    }
    for (let i = 0; i < n; i++) {
      const o = vd.off + i * stride;
      verts[i * 3] = dv.getFloat32(o, true); verts[i * 3 + 1] = dv.getFloat32(o + 4, true); verts[i * 3 + 2] = dv.getFloat32(o + 8, true);
      if (stride >= uvAt + 4) { uvs[i * 2] = dv.getInt16(o + uvAt, true) / LEAD_UV; uvs[i * 2 + 1] = dv.getInt16(o + uvAt + 2, true) / LEAD_UV; }
      if (normals) { normals[i * 3] = nb(u8[o + nAt + 2]!); normals[i * 3 + 1] = nb(u8[o + nAt + 1]!); normals[i * 3 + 2] = nb(u8[o + nAt]!); }
      if (bones && weights) for (let k = 0; k < 4; k++) { const b = u8[o + 12 + k]!; bones[i * 4 + k] = map[b] ?? b; weights[i * 4 + k] = u8[o + 16 + k]! / 255; }
    }
    const indices = new Uint32Array(ni);
    for (let i = 0; i < ni; i++) indices[i] = is === 4 ? dv.getUint32(id.off + i * 4, true) : dv.getUint16(id.off + i * 2, true);
    out.push({ verts, normals, uvs, indices, material: u32(find(it, H_MATERIAL)), bones, weights });
  }
  return out;
}

// ---------- skeleton ----------
export interface LeadBone { name: string; parent: number; /** world rotation x, y, z, w */ q: number[]; /** world position */ t: number[] }

/**
 * The skeleton inside a LEAD SkeletalMesh object: big-endian bone records (Xbox 360 serialization). Conviction: FFFFFFFF,
 * "Bone", hash 3ADE68B1, u32 6; Blacklist: (FFFFFFFF,) hash 3ADE68B1, u32 8 (the first bone follows the "Sklt" head without
 * a marker; versions 7–9 too). From the hash on all are the same: version, world rotation, its inverse, local rotation (conjugated), its
 * inverse (x, y, z, w), world position, local position, f32 distance to the parent, i16 index, parent, first child, next
 * sibling; then tagged fields and the name (FFFFFFFE, hash, u32 length, characters).
 */
export function parseLeadSkeleton(u8: Uint8Array): LeadBone[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out: LeadBone[] = [];
  for (let h = 0; h + 112 <= u8.length; h++) {
    if (u8[h] !== 0x3a || dv.getUint32(h) !== 0x3ade68b1) continue;
    const ver = dv.getUint32(h + 4);
    if (ver < 6 || ver > 9) continue;
    const f = (o: number) => dv.getFloat32(h + o);
    const index = dv.getInt16(h + 100), parent = dv.getInt16(h + 102);
    if (index !== out.length || parent >= index || (index === 0) !== (parent === -1)) continue;
    const q = [f(8), f(12), f(16), f(20)], len = Math.hypot(...q);
    if (!(Math.abs(len - 1) < 0.01)) continue;
    let name = '';
    for (let k = h + 104; k + 12 <= u8.length && k < h + 400; k++) {
      if (dv.getUint32(k) !== 0xfffffffe) continue;
      const n = dv.getUint32(k + 8);
      if (n > 0 && n < 128 && k + 12 + n <= u8.length) name = new TextDecoder('latin1').decode(u8.subarray(k + 12, k + 12 + n));
      break;
    }
    out.push({ name: name || `bone${index}`, parent, q, t: [f(72), f(76), f(80)] });
    h += 103;
  }
  return out;
}

// ---------- .ass: texture data ----------
// The level's .ass (EPCK too) unpacks to: u32 version (5), u32 directory size, the directory as records — among them the
// array 0x0b9c9184 of [id 0x76169c9b, size 0xf12b7ed1], one per resource in data order — and then the resources one after
// another: records type (1 2D, 2 cube, 3 volume), format (4 DXT1, 6 DXT5, 10 L8, 1 RGBA8), mips, width, height, depth,
// two flags, and the pixels (all mips) in the record 0x8f90d70b. Resources are found by id (the materials' texture refs).
interface AssRes { epck: Epck; off: number; size: number }
const assRes = new Map<number, AssRes>();
const assFiles = new Map<Blob, Promise<void>>();

async function registerAss(file: BlobFile): Promise<void> {
  const epck = await Epck.open(file);
  const h = await epck.read(0, 8), dv = new DataView(h.buffer, h.byteOffset, 8), total = dv.getUint32(4, true);
  if (total > epck.size - 8) throw new Error('.ass: неверный размер каталога');
  const dir = await epck.read(8, 8 + total), dd = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const recs = leadRecords(dir, 0, dir.length);
  // Conviction (version 5): textures only, in data order after the directory (offsets = running sum of the sizes);
  // Blacklist (version 7): the textures' list and the meshes' list 0x5f463ef9 carry absolute offsets 0x9ededad3
  for (const name of [0x0b9c9184, 0x5f463ef9]) {
    let off = 8 + total;
    for (const it of recs.find((r) => r.name === name)?.items ?? []) {
      const id = it.find((r) => r.name === 0x76169c9b), sz = it.find((r) => r.name === 0xf12b7ed1), at = it.find((r) => r.name === 0x9ededad3);
      if (!id || !sz) break;
      const size = dd.getUint32(sz.off, true), key = dd.getUint32(id.off, true);
      if (at) off = dd.getUint32(at.off, true);
      if (!assRes.has(key)) assRes.set(key, { epck, off, size });
      off += size;
    }
  }
}

/**
 * Blacklist: ids of the .ass resources are CRC-32 (MSB first, polynomial 0x04C11DB7, initial 0, final xor ~0) of the
 * object's lower-case path "package.group.name" (LeadMesh and LeadTexture objects; their bytes in the .umd are stubs).
 */
const CRC_TAB = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1; t[i] = c >>> 0; }
  return t;
})();
export function leadHash(s: string): number {
  let c = 0;
  for (let i = 0; i < s.length; i++) c = ((c << 8) ^ CRC_TAB[((c >>> 24) ^ s.charCodeAt(i)) & 0xff]!) >>> 0;
  return (c ^ 0xffffffff) >>> 0;
}
/** Resource id of an export (by its path in the package). */
export function leadObjectId(pkg: UPackage, exp: UExport): number {
  const base = pkg.fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');
  return leadHash(`${base}.${pkg.objPath(pkg.exports.indexOf(exp) + 1)}`.toLowerCase());
}
/** True if the opened .ass containers hold the export's data. */
export function hasLeadResource(pkg: UPackage, exp: UExport): boolean { return assRes.has(leadObjectId(pkg, exp)); }
/** The export's data: its .ass resource (Blacklist), else the object's bytes in the package. */
export async function leadObjectData(pkg: UPackage, exp: UExport): Promise<Uint8Array> {
  const res = assRes.get(leadObjectId(pkg, exp));
  if (res) return res.epck.read(res.off, res.off + res.size);
  return (await pkg.reader(exp)).u8;
}
function leadAss(file: BlobFile): Promise<void> {
  let p = assFiles.get(file);
  if (!p) { p = registerAss(file); assFiles.set(file, p); p.catch(() => assFiles.delete(file)); }
  return p;
}

const H_TYPE = 0xda999597, H_FORMAT = 0xd7948cb7, H_W = 0xb7373755, H_H = 0x9a4f20dd;
const texCache = new Map<number, Promise<{ width: number; height: number; rgba: Uint8Array } | null>>();

/** A texture of the opened .ass files by id (the first mip), or null if no container has it. */
export function leadTexture(id: number): Promise<{ width: number; height: number; rgba: Uint8Array } | null> {
  let p = texCache.get(id);
  if (p) return p;
  p = (async () => {
    const res = assRes.get(id);
    if (!res) return null;
    return decodeLeadTexture(await res.epck.read(res.off, res.off + res.size));
  })();
  texCache.set(id, p);
  return p;
}

/**
 * A texture resource (records type, format, mips, sizes, pixels) — from an .ass, or inside a LeadTexture object
 * (character containers PEC-*.umd have no .ass: their textures are LeadTexture objects with the same records).
 */
export async function decodeLeadTexture(u8: Uint8Array): Promise<{ width: number; height: number; rgba: Uint8Array } | null> {
  {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let start = 0;
    while (start + 8 <= u8.length && dv.getUint32(start + 4, true) !== H_TYPE) start++;
    if (start + 8 > u8.length) return null;
    const recs = leadRecords(u8, start, u8.length), val = (h: number) => { const r = recs.find((x) => x.name === h); return r && r.size >= 4 ? dv.getUint32(r.off, true) : 0; };
    const type = val(H_TYPE), fmt = val(H_FORMAT), w = val(H_W), h = val(H_H), data = recs.find((r) => r.name === H_DATA);
    if (!data || type !== 1 || !w || !h) return null;
    const { decodeDXT } = await import('@gmvjs/core/images/dds');
    const px = new DataView(u8.buffer, u8.byteOffset + data.off, data.size);
    if (fmt === 4 || fmt === 6) {
      const need = Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * (fmt === 4 ? 8 : 16);
      if (data.size < need) return null;
      return { width: w, height: h, rgba: decodeDXT(px, 0, w, h, fmt === 4 ? 1 : 5) };
    }
    if (fmt === 10 && data.size >= w * h) {
      const rgba = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) { const v = px.getUint8(i); rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255; }
      return { width: w, height: h, rgba };
    }
    if (fmt === 1 && data.size >= w * h * 4) {
      const rgba = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i++) { rgba[i * 4] = px.getUint8(i * 4 + 2); rgba[i * 4 + 1] = px.getUint8(i * 4 + 1); rgba[i * 4 + 2] = px.getUint8(i * 4); rgba[i * 4 + 3] = px.getUint8(i * 4 + 3); }
      return { width: w, height: h, rgba };
    }
    return null;
  }
}

/** Texture refs of a LeadMaterial (`<material>_l3d`): the colour map is the reference 0xbd7d8f02 (0x95e5753d normal, 0x089c34b5 specular). */
export function leadMaterialTextures(u8: Uint8Array): { diffuse: number; normal: number; specular: number } {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), recs = leadObjectRecords(u8);
  const ref = (h: number) => { const r = recs.find((x) => x.name === h && (x.kind & 15) === 1); return r && r.size >= 4 ? dv.getUint32(r.off, true) : 0; };
  return { diffuse: ref(0xbd7d8f02), normal: ref(0x95e5753d), specular: ref(0x089c34b5) };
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
  others.sort((a, b) => +!/^(conviction|blacklist)\.umd$/i.test(a.name) - +!/^(conviction|blacklist)\.umd$/i.test(b.name));
  for (const f of others) {
    try { const h = await readRange(f, 0, 64); if (isLeadContainer(h)) await leadUmd(f); } catch { /* not ours */ }
  }
  // the levels' texture data
  for (const f of siblings) {
    if (!/\.ass$/i.test(f.name)) continue;
    try { await leadAss(f); } catch { /* not a texture container */ }
  }
  const umd = await leadUmd(file);
  const entries: LeadEntry[] = [];
  for (const f of umd.files) {
    const v = vfiles.get(f.name.toLowerCase());
    if (!v || v.owner !== umd) continue;
    // a level: the whole map package (read by the ue2-map format)
    if (/\.unr$/i.test(f.name)) { if (coveredVirtual(v, 0, Math.min(v.size, 64))) entries.push({ path: v.name.toLowerCase(), size: v.size, map: v }); continue; }
    // texture packages: only opened (materials are found through them), objects are not listed
    if (/\.utx$/i.test(f.name)) { try { packageArchive(await openLeadPackage(v), v.name, () => false); } catch { /* no header */ } continue; }
    // meshes, characters and NPC presets (animations/legopresets/*.ulx: LegoPreset)
    if (!/\.(usx|ukx|ulx)$/i.test(f.name)) continue;
    let pkg: UPackage;
    try { pkg = await openLeadPackage(v); } catch { continue; }
    const byName = new Map<string, number>();
    pkg.exports.forEach((e, i) => { if (e.className === 'LeadMesh') byName.set(e.name.toLowerCase(), i); });
    const inner = packageArchive(pkg, v.name, (e, _i, kind) => {
      if (kind === 'lego') return coveredVirtual(v, e.offset, e.offset + e.size);
      if (kind !== 'sm' && kind !== 'skm') return false;
      const l = byName.get(`${e.name.toLowerCase()}_l3d`);
      const le = l === undefined ? null : pkg.exports[l]!;
      return !!le && le.size > 0 && (coveredVirtual(v, le.offset, le.offset + le.size) || hasLeadResource(pkg, le));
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
