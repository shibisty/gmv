// Xbox / Xbox 360 disc images (.iso): the XDVDFS game partition. Sector 32 of the partition holds the volume descriptor
// "MICROSOFT*XBOX*MEDIA", u32 root directory sector, u32 root directory size. The partition starts at 0 (images made by
// extract tools, XGD1), 0xFD90000 (XGD2 Xbox 360 discs: the video partition comes first) or 0x2080000 (XGD3).
// A directory is a binary tree of 4-byte aligned entries: u16 left, u16 right (offsets in 4-byte units, 0 = none; 0xFFFF
// = padding), u32 start sector, u32 size, u8 attributes (0x10 = directory), u8 name length, name. Sectors are 2048 bytes.
// The files are read as slices of the image, so a 8 GB image costs only its directory tables.
import { createArchive, readRange } from './common';
import type { Archive, ArchiveEntry, BlobFile } from '../types';

const SECTOR = 2048;
const MAGIC = 'MICROSOFT*XBOX*MEDIA';
/** Partition offsets to try: plain XISO, XGD2, XGD3, XGD1 retail. */
export const XISO_BASES = [0, 0xfd90000, 0x2080000, 0x18300000];

export async function findXisoBase(file: BlobFile): Promise<number | null> {
  for (const base of XISO_BASES) {
    if (base + 0x10000 + 0x20 > file.size) continue;
    const h = await readRange(file, base + 0x10000, base + 0x10000 + 20);
    if (String.fromCharCode(...h) === MAGIC) return base;
  }
  return null;
}

interface IsoEntry extends ArchiveEntry { off: number; len: number; name: string }

/** A slice of the image as a file of its own (name and path inside the image). */
function sliceFile(file: BlobFile, off: number, size: number, path: string): BlobFile {
  const b = file.slice(off, off + size) as Blob & { name?: string; webkitRelativePath?: string };
  Object.defineProperty(b, 'name', { value: path.slice(path.lastIndexOf('/') + 1) });
  Object.defineProperty(b, 'webkitRelativePath', { value: path });
  return b as BlobFile;
}

export async function openXiso(file: BlobFile): Promise<Archive> {
  const base = await findXisoBase(file);
  if (base === null) throw new Error(`${file.name}: не образ диска Xbox (нет «${MAGIC}»)`);
  const vd = await readRange(file, base + 0x10000, base + 0x10000 + 0x20);
  const dv0 = new DataView(vd.buffer, vd.byteOffset, vd.byteLength);
  const entries: IsoEntry[] = [];
  const td = new TextDecoder('latin1');
  let dirs = 0;
  const walk = async (sector: number, size: number, prefix: string, depth: number): Promise<void> => {
    if (depth > 32 || ++dirs > 100000 || size <= 0 || size > 64 << 20) return;
    const at = base + sector * SECTOR;
    if (at + size > file.size) return;
    const d = await readRange(file, at, at + size);
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    const stack = [0], seen = new Set<number>(), subs: Array<[number, number, string]> = [];
    while (stack.length) {
      const o = stack.pop()!;
      if (seen.has(o) || o + 14 > d.length) continue;
      seen.add(o);
      const left = dv.getUint16(o, true), right = dv.getUint16(o + 2, true);
      if (left === 0xffff) continue;
      const start = dv.getUint32(o + 4, true), len = dv.getUint32(o + 8, true), attr = d[o + 12]!, nl = d[o + 13]!;
      const name = td.decode(d.subarray(o + 14, o + 14 + nl));
      if (left) stack.push(left * 4);
      if (right) stack.push(right * 4);
      if (!name) continue;
      const path = (prefix + name).toLowerCase();
      if (attr & 0x10) subs.push([start, len, prefix + name + '/']);
      else if (base + start * SECTOR + len <= file.size) entries.push({ path, size: len, len, off: base + start * SECTOR, name: prefix + name });
    }
    for (const [s, l, p] of subs) await walk(s, l, p, depth + 1);
  };
  await walk(dv0.getUint32(20, true), dv0.getUint32(24, true), '', 0);
  entries.sort((a, b) => a.path.localeCompare(b.path));
  const byPath = new Map(entries.map((e) => [e.path, e]));
  return createArchive<IsoEntry>({
    name: file.name,
    kind: 'xiso',
    version: base,
    entries,
    lookup: (p) => byPath.get(p.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()) ?? null,
    read: (e) => readRange(file, e.off, e.off + e.len),
    blobOf: (e) => sliceFile(file, e.off, e.len, e.name),
  });
}
