// DOOM 3 BFG Edition .resources: magic 0xD000000D, table offset and length (big-endian); the table is a big-endian count
// and records (string: little-endian length + bytes, then big-endian offset and length). Files are stored uncompressed.
// Images are generated/images/<image>#__UUCC.bimage (UU texture usage, CC cube layout): the texture index gets
// "<image>" with the best usage (diffuse, then default…); alpha-tested diffuse maps (YCoCg, no alpha) are served together
// with their coverage map (#__10) so the codec can restore the alpha.
import { normPath } from '@gmvjs/core/binary';
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';

interface RezEntry extends ArchiveEntry { off: number; size: number }

export const RESOURCES_MAGIC = 0xd000000d;

/** Usage preference for the texture index: diffuse, default, light, specular, bump, the rest. */
const USAGE_RANK: Record<string, number> = { '01': 0, '02': 1, '05': 2, '00': 3, '03': 4 };
const IMG = /^generated\/images\/(.+)#__(\d\d)(\d\d)\.bimage$/;

export async function openResources(file: BlobFile): Promise<Archive> {
  const h = new DataView(await file.slice(0, 12).arrayBuffer());
  if (h.byteLength < 12 || h.getUint32(0) !== RESOURCES_MAGIC) throw new Error(`${file.name}: не .resources (нет сигнатуры 0xD000000D)`);
  const to = h.getUint32(4), tl = h.getUint32(8);
  const u8 = await readRange(file, to, to + tl), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const n = dv.getInt32(0), entries: RezEntry[] = [];
  let p = 4;
  for (let i = 0; i < n && p + 4 <= u8.length; i++) {
    const len = dv.getInt32(p, true);
    p += 4;
    let s = '';
    for (let k = 0; k < len; k++) s += String.fromCharCode(u8[p + k]!);
    p += len;
    entries.push({ path: normPath(s).toLowerCase(), off: dv.getUint32(p), size: dv.getUint32(p + 4) });
    p += 8;
  }
  // the best image per name, and coverage maps
  const best = new Map<string, [RezEntry, number]>(), coverage = new Map<string, RezEntry>();
  for (const e of entries) {
    const m = IMG.exec(e.path);
    if (!m) continue;
    if (m[2] === '10') { coverage.set(m[1]!, e); continue; }
    const r = USAGE_RANK[m[2]!] ?? 9, cur = best.get(m[1]!);
    if (!cur || r < cur[1]) best.set(m[1]!, [e, r]);
  }
  const read = (e: RezEntry) => readRange(file, e.off, e.off + e.size);
  const coverOf = new Map<RezEntry, RezEntry>();
  for (const [k, [e]] of best) { const c = coverage.get(k); if (c && /#__01\d\d\.bimage$/.test(e.path)) coverOf.set(e, c); }
  const arch = createArchive<RezEntry>({
    name: file.name, kind: 'resources', version: 1, entries, read,
    async fileBytes(e) {
      const c = coverOf.get(e), a = await read(e);
      if (!c) return a.slice().buffer;
      const b = await read(c), out = new Uint8Array(a.length + b.length);
      out.set(a); out.set(b, a.length);
      return out.buffer;
    },
  });
  for (const [k, [e]] of best) arch.byKey.set(k, e);
  return arch;
}
