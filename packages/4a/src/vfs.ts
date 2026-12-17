// 4A Engine archives. Metro 2033 (2010): content.vfi index + *.vfs0/1 data.
// .vfi is a chain of chunks [id u32, size u32]: −1 = header (GUID), 0..N = archives. Inside an archive: 0 = .vfs file name and size,
// 1 = file records [key u32, offset, size, compressed size, name length, name XORed (low byte of the key), 0], 2 = service data.
// Compressed files are a chain of QuickLZ blocks (level 3).
import { normPath } from '@gmvjs/core/binary';
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import { lz4Block } from '@gmvjs/codecs';
import { quicklzDecompress } from './quicklz';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';

interface VfsEntry extends ArchiveEntry { vfs: string; off: number; size: number; packed: number }

export function parseVfi(u: Uint8Array): Array<{ vfs: string; vfsSize: number; files: Array<{ path: string; off: number; size: number; packed: number }> }> {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), out: ReturnType<typeof parseVfi> = [];
  let p = 0;
  while (p + 8 <= u.length) {
    const id = dv.getUint32(p, true), size = dv.getUint32(p + 8 - 4, true), body = p + 8;
    p = body + size;
    if (id === 0xffffffff) continue;
    const arc = { vfs: '', vfsSize: 0, files: [] as Array<{ path: string; off: number; size: number; packed: number }> };
    for (let q = body; q + 8 <= body + size;) {
      const sid = dv.getUint32(q, true), ss = dv.getUint32(q + 4, true), b = q + 8;
      q = b + ss;
      if (sid === 0) { let s = ''; for (let k = b; k < b + ss - 4 && u[k]; k++) s += String.fromCharCode(u[k]!); arc.vfs = s; arc.vfsSize = dv.getUint32(b + ss - 4, true); }
      else if (sid === 1) {
        for (let r = b; r + 20 <= b + ss;) {
          const key = u[r]!, off = dv.getUint32(r + 4, true), fsize = dv.getUint32(r + 8, true), packed = dv.getUint32(r + 12, true), nl = dv.getUint32(r + 16, true);
          let name = '';
          for (let k = 0; k < nl - 1; k++) name += String.fromCharCode(u[r + 20 + k]! ^ key);
          arc.files.push({ path: name, off, size: fsize, packed });
          r += 20 + nl;
        }
      }
    }
    out.push(arc);
  }
  return out;
}

/**
 * Metro 2033 (Steam) patch content.upk0, 1, 2…: u32 0, u32 index offset; the files (QuickLZ chains or stored), then the index:
 * 8 bytes, then chunks like in .vfi — 1 = file records [key, offset from the start of the .upk, size, compressed size,
 * name length, name XORed] with full names "content\…", 2 = 4 bytes, 3 = 16 bytes (hash).
 * Patches add files (new levels l08_market_launch, l16_frontline_launch, the railgun) and replace old ones (level.bin, scripts).
 */
export function parseUpk(tail: Uint8Array): Array<{ path: string; off: number; size: number; packed: number }> {
  const dv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength), files: Array<{ path: string; off: number; size: number; packed: number }> = [];
  for (let q = 8; q + 8 <= tail.length;) {
    const id = dv.getUint32(q, true), ss = dv.getUint32(q + 4, true), b = q + 8;
    if (b + ss > tail.length) break;
    q = b + ss;
    if (id !== 1) continue;
    for (let r = b; r + 20 <= b + ss;) {
      const key = tail[r]!, off = dv.getUint32(r + 4, true), size = dv.getUint32(r + 8, true), packed = dv.getUint32(r + 12, true), nl = dv.getUint32(r + 16, true);
      if (r + 20 + nl > b + ss) break;
      let name = '';
      for (let k = 0; k < nl - 1; k++) name += String.fromCharCode(tail[r + 20 + k]! ^ key);
      files.push({ path: name, off, size, packed });
      r += 20 + nl;
    }
  }
  return files;
}

/** Open content.vfi; .vfs files are looked up among the files selected with it (or in the same folder); content.upk* patches go on top. */
export async function openVfi(file: BlobFile, siblings: readonly BlobFile[]): Promise<Archive> {
  const arcs = parseVfi(await readRange(file, 0, file.size));
  const byName = new Map(siblings.map((f) => [f.name.toLowerCase(), f]));
  const byPath = new Map<string, VfsEntry>(), missing: string[] = [];
  for (const a of arcs) {
    if (!byName.has(a.vfs.toLowerCase())) { missing.push(a.vfs); continue; }
    for (const f of a.files) if (f.size || f.packed) { const path = normPath(f.path.replace(/^content\\/i, '')); byPath.set(path, { path, size: f.size, vfs: a.vfs.toLowerCase(), off: f.off, packed: f.packed }); }
  }
  if (!byPath.size) throw new Error(`${file.name}: не найдены файлы данных ${missing.join(', ')} — выберите их вместе с .vfi (или папку игры)`);
  const upks = siblings.filter((f) => /\.upk\d+$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (const up of upks) {
    try {
      const h8 = await readRange(up, 0, 8), head = new DataView(h8.buffer, h8.byteOffset, 8), io = head.getUint32(4, true);
      if (head.getUint32(0, true) !== 0 || io < 8 || io >= up.size) continue;
      for (const f of parseUpk(await readRange(up, io, up.size))) {
        if (!f.size && !f.packed) continue;
        const path = normPath(f.path.replace(/^content\\/i, ''));
        byPath.set(path, { path, size: f.size, vfs: up.name.toLowerCase(), off: f.off, packed: f.packed });
      }
    } catch { /* not a patch */ }
  }
  return createArchive<VfsEntry>({
    name: file.name,
    kind: '4a-vfi',
    version: 2033,
    entries: [...byPath.values()],
    async read(e) {
      const vfs = byName.get(e.vfs)!, u = await readRange(vfs, e.off, e.off + e.packed);
      return e.packed === e.size ? u : quicklzDecompress(u, e.size);
    },
  });
}

// ---------- .vfx (Last Light 2013, Metro 2033 Redux / Last Light Redux 2014) ----------
// Header: u32 version (1), u32 compression (1), GUID ×16, u32 package count, u32 entry count, u32 duplicate count.
// Packages: name (null-terminated) [Redux: u32 count + level names], u32 .vfs size.
// Entries (a flat array, entry 0 is the root folder):
//   folder: u16 flags (0x10 Last Light, 0x08 Redux), u16 child count, u32 first child index;
//   file:   u16 flags (0), u16 package index, u32 offset, u32 size, u32 compressed size;
//   then u8 name length (with the key byte), u8 XOR key, name ^ key, 0. A name with "\" is a full path (patch.vfx0).
// Then [Redux] duplicates (12 bytes each, not needed: the same files under other levels' packages).
// Compression: Last Light — a QuickLZ block chain like Metro 2033; Redux — LZ4 blocks [u32 size with this 8-byte header,
//   u32 unpacked size] whose matches reach back into the previous blocks (one output buffer).
export interface VfxPackage { name: string; levels: string[]; size: number }
export interface VfxFile { path: string; pkg: number; off: number; size: number; packed: number }
export interface VfxIndex { redux: boolean; packages: VfxPackage[]; files: VfxFile[] }

export function parseVfx(u: Uint8Array): VfxIndex {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 36 || dv.getUint32(0, true) !== 1) throw new Error('.vfx: неизвестная версия индекса');
  const npk = dv.getUint32(24, true), nent = dv.getUint32(28, true), ndup = dv.getUint32(32, true);
  const cstr = (p: number): [string, number] => { let s = ''; while (p < u.length && u[p]) s += String.fromCharCode(u[p++]!); return [s, p + 1]; };
  // Redux lists the levels of every package: a u32 count right after the first name
  const [first, afterFirst] = cstr(36);
  const redux = ndup > 0 || (afterFirst + 8 <= u.length && dv.getUint32(afterFirst, true) < 256 && /^content\d\d\.vfs\d$/.test(first) && u[afterFirst + 4]! >= 0x20);
  let p = 36;
  const packages: VfxPackage[] = [];
  for (let i = 0; i < npk; i++) {
    const [name, q] = cstr(p);
    p = q;
    const levels: string[] = [];
    if (redux) { const c = dv.getUint32(p, true); p += 4; for (let k = 0; k < c; k++) { const [l, r] = cstr(p); levels.push(l); p = r; } }
    packages.push({ name, levels, size: dv.getUint32(p, true) });
    p += 4;
  }
  const DIR = redux ? 0x08 : 0x10;
  type E = { dir: boolean; a: number; first: number; off: number; size: number; packed: number; name: string };
  const ents: E[] = [];
  for (let i = 0; i < nent; i++) {
    if (p + 10 > u.length) throw new Error('.vfx: индекс обрезан');
    const fl = dv.getUint16(p, true), a = dv.getUint16(p + 2, true), dir = (fl & DIR) !== 0;
    const e: E = { dir, a, first: 0, off: 0, size: 0, packed: 0, name: '' };
    let q: number;
    if (dir) { e.first = dv.getUint32(p + 4, true); q = p + 8; }
    else { e.off = dv.getUint32(p + 4, true); e.size = dv.getUint32(p + 8, true); e.packed = dv.getUint32(p + 12, true); q = p + 16; }
    const len = u[q]!, key = u[q + 1]!;
    let name = '';
    for (let k = q + 2; k < q + 1 + len; k++) name += String.fromCharCode(u[k]! ^ key);
    if (u[q + 1 + len] !== 0) throw new Error(`.vfx: запись ${i} повреждена`);
    e.name = name;
    ents.push(e);
    p = q + 2 + len;
  }
  void ndup;
  const files: VfxFile[] = [], seen = new Set<number>();
  const walk = (i: number, prefix: string, depth: number) => {
    const e = ents[i];
    if (!e || seen.has(i) || depth > 64) return;
    seen.add(i);
    const path = e.name.includes('\\') ? e.name : prefix ? `${prefix}\\${e.name}` : e.name;
    if (!e.dir) { files.push({ path, pkg: e.a, off: e.off, size: e.size, packed: e.packed }); return; }
    for (let k = 0; k < e.a; k++) walk(e.first + k, path, depth + 1);
  };
  walk(0, '', 0);
  return { redux, packages, files };
}

interface VfxEntry extends ArchiveEntry { pkg: string; off: number; size: number; packed: number; lz4: boolean }

/** LZ4 blocks of Redux: [u32 block size with the header, u32 unpacked size] + an LZ4 block referring back into earlier output. */
export function reduxDecompress(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size), dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  let p = 0, o = 0;
  while (p + 8 <= src.length && o < size) {
    const bs = dv.getUint32(p, true), us = dv.getUint32(p + 4, true);
    if (bs < 8 || p + bs > src.length || o + us > size) throw new Error('LZ4 (Redux): повреждённый блок');
    const end = lz4Block(src, p + 8, p + bs, out, o);
    if (end !== o + us) throw new Error('LZ4 (Redux): размер блока не совпал');
    o = end; p += bs;
  }
  if (o !== size) throw new Error('LZ4 (Redux): данные обрезаны');
  return out;
}

/** content.vfx (+ patch.vfx0 among the siblings: its files replace the originals); .vfs packages are looked up among the siblings. */
export async function openVfx(file: BlobFile, siblings: readonly BlobFile[]): Promise<Archive> {
  const byName = new Map(siblings.map((f) => [f.name.toLowerCase(), f]));
  byName.set(file.name.toLowerCase(), file);
  const indexes = [file, ...siblings.filter((f) => f !== file && /^patch\.vfx\d*$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name))];
  const map = new Map<string, VfxEntry>(), missing = new Set<string>();
  let redux = false;
  for (const ix of indexes) {
    const v = parseVfx(await readRange(ix, 0, ix.size));
    redux ||= v.redux;
    for (const f of v.files) {
      const pk = v.packages[f.pkg];
      if (!pk) continue;
      if (!byName.has(pk.name.toLowerCase())) { missing.add(pk.name); continue; }
      const path = normPath(f.path.replace(/^content\\/i, ''));
      map.set(path, { path, size: f.size, pkg: pk.name.toLowerCase(), off: f.off, packed: f.packed, lz4: v.redux });
    }
  }
  const entries = [...map.values()];
  if (!entries.length) throw new Error(`${file.name}: не найдены файлы данных ${[...missing].slice(0, 4).join(', ')} — выберите их вместе с .vfx (или папку игры)`);
  return createArchive<VfxEntry>({
    name: file.name,
    kind: '4a-vfx',
    version: redux ? 2014 : 2013, // Redux (2014) or Last Light (2013)
    entries,
    async read(e) {
      const u = await readRange(byName.get(e.pkg)!, e.off, e.off + e.packed);
      if (e.packed === e.size) return u;
      return e.lz4 ? reduxDecompress(u, e.size) : quicklzDecompress(u, e.size);
    },
  });
}
