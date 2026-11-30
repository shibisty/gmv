// Silent Hill (PlayStation): the data archive SILENT. has no header; its table of files lives in the main executable
// (SLUS_007.07, SLES_015.14, SLPM_861.92). An entry is 12 bytes: u32 (start sector : 19 | size in 256-byte blocks : 13),
// u32 (path index : 4 | 4 six-bit name characters : 24 | …), u32 (4 more name characters : 24 | type : 4) — a character
// is (code − 0x20) & 0x3F. The sectors are CD sectors (absolute), so a file sits at (sector − first sector) · 2048 in
// SILENT.; files of HILL. (XA audio, video) are not exposed. Documented by the Silent Hill decompilation project.
import { createArchive } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';

export const DIRS_NTSC = ['1ST', 'ANIM', 'BG', 'CHARA', 'ITEM', 'MISC', 'SND', 'TEST', 'TIM', 'VIN', 'XA'];
export const DIRS_PAL = ['1ST', 'ANIM', 'BG', 'CHARA', 'ITEM', 'MISC', 'SND', 'TEST', 'TIM', 'VIN', 'VIN2', 'VIN3', 'VIN4', 'VIN5', 'XA'];
export const TYPES = ['TIM', 'VAB', 'BIN', 'DMS', 'ANM', 'PLM', 'IPD', 'ILM', 'TMD', 'DAT', 'KDT', 'CMP', 'TXT', 'UU1', 'UU2', ''];

/** Executables of the releases (the table is found by scanning, the name only marks the file). */
export const EXE_NAME = /^s[lc][a-z]{2}[_-]\d{3}\.\d{2}(;1)?$/i;

export interface Sh1File { sector: number; size: number; dir: number; name: string; type: number }

const NAME_OK = /^[0-9A-Z_!-]+$/;

function decodeEntry(dv: DataView, o: number): Sh1File {
  const m = dv.getUint32(o, true), a = dv.getUint32(o + 4, true), b = dv.getUint32(o + 8, true);
  let name = '';
  for (let s = 4; s < 28; s += 6) name += String.fromCharCode(32 + ((a >>> s) & 63));
  for (let s = 0; s < 24; s += 6) name += String.fromCharCode(32 + ((b >>> s) & 63));
  return { sector: m & 0x7ffff, size: (m >>> 19) * 256, dir: a & 15, name: name.trim(), type: (b >>> 24) & 15 };
}

const valid = (f: Sh1File): boolean => f.sector >= 16 && NAME_OK.test(f.name) && f.dir < 15;

/**
 * The file table in the executable: the longest run of valid entries (2074 in the NTSC and Japanese releases at 0xB91C,
 * 2310 in the PAL release).
 */
export function findFileTable(exe: Uint8Array): Sh1File[] {
  const dv = new DataView(exe.buffer, exe.byteOffset, exe.byteLength);
  let best: Sh1File[] = [];
  for (let o = 0; o + 12 <= exe.length; o += 4) {
    const run: Sh1File[] = [];
    for (let p = o; p + 12 <= exe.length; p += 12) {
      const f = decodeEntry(dv, p);
      if (!valid(f)) break;
      run.push(f);
    }
    if (run.length > best.length) { best = run; o += Math.max(0, run.length - 1) * 12; }
  }
  if (best.length < 100) throw new Error('Silent Hill: в исполняемом файле не найдена таблица файлов');
  return best;
}

export const fileName = (f: Sh1File, dirs: readonly string[]): string => `${dirs[f.dir] ?? `DIR${f.dir}`}/${f.name}${TYPES[f.type] ? `.${TYPES[f.type]}` : ''}`;

export interface Sh1Entry extends ArchiveEntry { off: number; file: Sh1File | null }
export type Sh1Archive = Archive & { sh1: { files: Sh1File[]; dirs: readonly string[]; silent: BlobFile } };

/** SILENT. as an archive: the table of the executable found among the siblings (same disc image or folder). */
export async function openSilent(silent: BlobFile, siblings: readonly BlobFile[]): Promise<Sh1Archive> {
  const exe = siblings.find((f) => EXE_NAME.test(f.name.replace(/^.*[\\/]/, '')));
  if (!exe) throw new Error('Silent Hill: рядом с SILENT. нет исполняемого файла игры (SLUS_007.07) — откройте образ диска целиком');
  const files = findFileTable(new Uint8Array(await exe.arrayBuffer()));
  const dirs = files.length > 2200 ? DIRS_PAL : DIRS_NTSC;
  // SILENT. starts at the sector of its first file (the lowest of the table; HILL. follows it on the disc)
  const base = Math.min(...files.map((f) => f.sector));
  const entries: Sh1Entry[] = [];
  for (const f of files) {
    const off = (f.sector - base) * 2048;
    if (off < 0 || !f.size || off + f.size > silent.size || dirs[f.dir] === 'XA') continue;
    entries.push({ path: fileName(f, dirs).toLowerCase(), size: f.size, off, file: f });
  }
  // a whole map: all chunks BG/<map><XX><ZZ>.IPD of the map together
  const maps = new Set<string>();
  for (const e of entries) { const m = /^bg\/([a-z_]+?)[0-9a-f]{4}\.ipd$/.exec(e.path); if (m) maps.add(m[1]!); }
  for (const m of [...maps].sort()) entries.push({ path: `bg/${m}.sh1map`, size: 0, off: 0, file: null });
  const byPath = new Map(entries.map((e) => [e.path, e]));
  const arch = createArchive<Sh1Entry>({
    name: silent.name,
    kind: 'sh1',
    version: files.length,
    entries,
    lookup: (p) => byPath.get(p.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()) ?? null,
    read: async (e) => (e.file ? new Uint8Array(await silent.slice(e.off, e.off + e.file.size).arrayBuffer()) : new TextEncoder().encode('SH1MAP')),
  }) as Sh1Archive;
  arch.sh1 = { files, dirs, silent };
  return arch;
}
