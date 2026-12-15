// CD images with an ISO 9660 file system: plain 2048-byte sector images (.iso) and raw 2352-byte images (.bin / .img
// of a .cue: PlayStation discs). A raw sector starts with the sync pattern 00 FF×10 00 and a header whose byte 15 is
// the mode: mode 1 keeps 2048 bytes of user data at offset 16, mode 2 form 1 (XA) at offset 24 after the subheader.
// Files are exposed as file-like objects that read only the sectors they need (an image can be 700 MB).
// ISO 9660: the primary volume descriptor in sector 16 ("CD001"), the root directory record at byte 156 of it;
// a directory record: length, extended attribute length, extent LBA (u32 LE+BE), size (u32 LE+BE), date, flags (bit 1 —
// directory), …, name length at 32, name at 33 ("NAME.EXT;1").
import { createArchive } from './common';
import type { Archive, ArchiveEntry, BlobFile } from '../types';

const USER = 2048;
const RAW = 2352;

/** Sector layout of an image: 2048 (plain) or 2352 (raw) bytes per sector; offset of the user data in a raw sector. */
export interface CdLayout { sector: 2048 | 2352; start: number }

async function bytes(file: Blob, a: number, b: number): Promise<Uint8Array> { return new Uint8Array(await file.slice(a, b).arrayBuffer()); }

const isSync = (h: Uint8Array, o = 0): boolean => {
  if (h.length < o + 12 || h[o] !== 0 || h[o + 11] !== 0) return false;
  for (let i = 1; i < 11; i++) if (h[o + i] !== 0xff) return false;
  return true;
};

/** A raw (2352) image: starts with a sector sync pattern. */
export const isRawCdImage = (head: Uint8Array): boolean => isSync(head);

/** Sector layout of an ISO 9660 image, or null when the image has no volume descriptor in sector 16. */
export async function detectCdLayout(file: Blob): Promise<CdLayout | null> {
  if (file.size >= 17 * RAW) {
    const s = await bytes(file, 16 * RAW, 16 * RAW + 32);
    if (isSync(s)) {
      const start = s[15] === 2 ? 24 : 16;
      const d = await bytes(file, 16 * RAW + start, 16 * RAW + start + 6);
      if (String.fromCharCode(...d.subarray(1, 6)) === 'CD001') return { sector: RAW, start };
    }
  }
  if (file.size >= 17 * USER) {
    const d = await bytes(file, 16 * USER, 16 * USER + 6);
    if (String.fromCharCode(...d.subarray(1, 6)) === 'CD001') return { sector: USER, start: 0 };
  }
  return null;
}

/**
 * The user data of a run of sectors as a Blob-like file: slice() and arrayBuffer() read only the sectors needed.
 * In a raw image every sector carries 2048 bytes of data at `start` (mode 2 form 2 sectors — XA audio, video — are read
 * the same way, so their content is not meaningful).
 */
export class CdFile {
  readonly type = '';
  constructor(private img: Blob, private lay: CdLayout, private lba: number, private off: number, readonly size: number, readonly name: string, readonly webkitRelativePath: string = name) {}

  slice(a = 0, b = this.size): CdFile {
    if (a < 0) a = Math.max(0, this.size + a);
    if (b < 0) b = Math.max(0, this.size + b);
    a = Math.min(a, this.size); b = Math.max(a, Math.min(b, this.size));
    return new CdFile(this.img, this.lay, this.lba, this.off + a, b - a, this.name, this.webkitRelativePath);
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    const out = new Uint8Array(this.size);
    if (!this.size) return out.buffer;
    const { sector, start } = this.lay;
    if (sector === USER) { out.set(await bytes(this.img, this.lba * USER + this.off, this.lba * USER + this.off + this.size)); return out.buffer; }
    // raw sectors: read the whole run at once, then copy the 2048-byte payloads
    const s0 = Math.floor(this.off / USER), s1 = Math.floor((this.off + this.size - 1) / USER);
    const raw = await bytes(this.img, (this.lba + s0) * RAW, (this.lba + s1 + 1) * RAW);
    let o = 0;
    for (let s = s0; s <= s1; s++) {
      const a = s === s0 ? this.off - s * USER : 0, b = s === s1 ? this.off + this.size - s * USER : USER;
      const base = (s - s0) * RAW + start;
      out.set(raw.subarray(base + a, base + b), o);
      o += b - a;
    }
    return out.buffer;
  }

  async text(): Promise<string> { return new TextDecoder().decode(await this.arrayBuffer()); }
  async bytes(): Promise<Uint8Array> { return new Uint8Array(await this.arrayBuffer()); }
  stream(): ReadableStream<Uint8Array> {
    const self = this;
    return new ReadableStream({ async start(c) { c.enqueue(new Uint8Array(await self.arrayBuffer())); c.close(); } });
  }
}

/** A file of the image as a file-like object (also for sectors given directly: Silent Hill's SILENT. table). */
export function cdFile(img: Blob, lay: CdLayout, lba: number, size: number, path: string): BlobFile {
  return new CdFile(img, lay, lba, 0, size, path.slice(path.lastIndexOf('/') + 1), path) as unknown as BlobFile;
}

interface CdEntry extends ArchiveEntry { lba: number; name: string }

/** ISO 9660 file name without the version (";1") and without a trailing dot ("SILENT." → "SILENT"). */
const cleanName = (n: string): string => n.replace(/;\d+$/, '').replace(/\.$/, '');

export type CdArchive = Archive & { cd: { image: BlobFile; layout: CdLayout } };

export async function openCdImage(file: BlobFile): Promise<CdArchive> {
  const lay = await detectCdLayout(file);
  if (!lay) throw new Error(`${file.name}: не образ CD (нет тома ISO 9660 «CD001» в секторе 16)`);
  const read = async (lba: number, size: number) => new Uint8Array(await new CdFile(file, lay, lba, 0, size, '').arrayBuffer());
  const pvd = await read(16, USER), dvp = new DataView(pvd.buffer);
  const entries: CdEntry[] = [], td = new TextDecoder('latin1');
  let dirs = 0;
  const walk = async (lba: number, size: number, prefix: string, depth: number): Promise<void> => {
    if (depth > 16 || ++dirs > 20000 || size <= 0 || size > 16 << 20) return;
    const d = await read(lba, size), dv = new DataView(d.buffer);
    for (let o = 0; o < d.length;) {
      const len = d[o]!;
      if (!len) { o = (Math.floor(o / USER) + 1) * USER; continue; }
      if (o + 33 > d.length) break;
      const el = dv.getUint32(o + 2, true), es = dv.getUint32(o + 10, true), flags = d[o + 25]!, nl = d[o + 32]!;
      const raw = d.subarray(o + 33, o + 33 + nl);
      o += len;
      if (nl === 1 && (raw[0] === 0 || raw[0] === 1)) continue; // "." and ".."
      const name = cleanName(td.decode(raw));
      if (flags & 2) await walk(el, es, prefix + name + '/', depth + 1);
      else entries.push({ path: (prefix + name).toLowerCase(), size: es, lba: el, name: prefix + name });
    }
  };
  await walk(dvp.getUint32(156 + 2, true), dvp.getUint32(156 + 10, true), '', 0);
  entries.sort((a, b) => a.path.localeCompare(b.path));
  const byPath = new Map(entries.map((e) => [e.path, e]));
  const arch = createArchive<CdEntry>({
    name: file.name,
    kind: 'cd',
    version: lay.sector,
    entries,
    lookup: (p) => byPath.get(cleanName(p.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase())) ?? null,
    read: (e) => read(e.lba, e.size ?? 0),
    blobOf: (e) => cdFile(file, lay, e.lba, e.size ?? 0, e.name),
  }) as CdArchive;
  arch.cd = { image: file, layout: lay };
  return arch;
}
