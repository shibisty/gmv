// Archives of the early X-Ray builds (LocatorAPI.cpp of the X-Ray 1.0 sources, ProcessArchive):
//   .xrp (2002 – March 2003, builds up to 1465): chunks [id u32, size u32]; chunk 1 (0x80000000 — LZHUF-packed) is the
//        file table: name\0, u32 "stored" (0 = the file is LZHUF-packed), u32 offset, u32 size;
//   .xp, .xp0… (May 2003 – 2005, builds 1469 – 2232): the same chunks; table record name\0, u32 offset, u32 size,
//        u32 compressed size; a file whose sizes differ is LZO1X-packed (rtc_decompress).
// Offsets count from the start of the archive file. Names are relative to the game data folder ("levels\l01\level").
import { normPath } from '@gmvjs/core/binary';
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import { lzo1xDecompress } from '@gmvjs/codecs';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { lzhufDecompress } from './lzhuf';

interface XrpEntry extends ArchiveEntry { off: number; stored: number; real: number; packed: number; lz: 'lzhuf' | 'lzo' | null }

const COMPRESSED = 0x80000000;

/** Parse the (unpacked) file table: `old` is the .xrp layout, otherwise .xp. Throws when the records do not fit the file. */
export function parseXrpTable(t: Uint8Array, old: boolean, fileSize: number): XrpEntry[] {
  const dv = new DataView(t.buffer, t.byteOffset, t.byteLength), out: XrpEntry[] = [];
  let q = 0;
  while (q < t.length) {
    let name = '';
    while (q < t.length && t[q]) name += String.fromCharCode(t[q++]!);
    q++;
    if (q + 12 > t.length) throw new Error('таблица файлов обрывается');
    const a = dv.getUint32(q, true), b = dv.getUint32(q + 4, true), c = dv.getUint32(q + 8, true);
    q += 12;
    if (old) {
      if (a > 1 || b + c > fileSize) throw new Error(`запись «${name}» не похожа на .xrp`);
      out.push({ path: normPath(name), size: c, off: b, stored: a, real: c, packed: c, lz: a ? null : 'lzhuf' });
    } else {
      if (a + c > fileSize || c > b * 2 + 64) throw new Error(`запись «${name}» не похожа на .xp`);
      if (!b && !c) continue; // folder
      out.push({ path: normPath(name), size: b, off: a, stored: b === c ? 1 : 0, real: b, packed: c, lz: b === c ? null : 'lzo' });
    }
  }
  return out;
}

export async function openXrp(file: BlobFile): Promise<Archive> {
  // find the table chunk by walking the chunk headers
  let tab: { comp: boolean; off: number; size: number } | null = null;
  for (let p = 0, n = 0; n < 64 && p + 8 <= file.size; n++) {
    const h = await readRange(file, p, p + 8), dv = new DataView(h.buffer, h.byteOffset, 8);
    const id = dv.getUint32(0, true), size = dv.getUint32(4, true);
    if (p + 8 + size > file.size) break;
    if ((id & ~COMPRESSED) >>> 0 === 1) { tab = { comp: (id & COMPRESSED) !== 0, off: p + 8, size }; break; }
    p += 8 + size;
  }
  if (!tab) throw new Error(`${file.name}: нет таблицы файлов (чанк 1)`);
  const raw = await readRange(file, tab.off, tab.off + tab.size), table = tab.comp ? lzhufDecompress(raw) : raw;
  // the layout follows the extension; the other one is tried too (renamed archives)
  const old = /\.xrp$/i.test(file.name);
  let entries: XrpEntry[];
  try { entries = parseXrpTable(table, old, file.size); }
  catch (e) { try { entries = parseXrpTable(table, !old, file.size); } catch { throw new Error(`${file.name}: ${(e as Error).message}`); } }
  return createArchive<XrpEntry>({
    name: file.name, kind: 'xray-xrp', version: old ? 1 : 2, entries,
    async read(e) {
      const u = await readRange(file, e.off, e.off + e.packed);
      if (e.lz === 'lzhuf') return lzhufDecompress(u);
      if (e.lz === 'lzo') { const out = new Uint8Array(e.real); lzo1xDecompress(u, 0, out); return out; }
      return u;
    },
  });
}
