// GAMEMAPS.<ext> opened as an archive of levels: with MAPHEAD.<ext> next to it, every map becomes a virtual file
// maps/NN <name>.w3dmap (the map planes, the game's palette from the executable); VSWAP.<ext> is listed too.
import { createArchive } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { exePalette } from './exe';
import { readMaps, type WolfMap } from './data';
import type { WolfGame } from './level';

interface Entry extends ArchiveEntry { read: () => Promise<Uint8Array> }

export const isGameMaps = (name: string) => /^gamemaps\.(wl[1-6]|sod|sd[1-3m])$/i.test(name.replace(/^.*[\\/]/, ''));
export const gameOfExt = (ext: string): WolfGame => (/^s[od]/i.test(ext) ? 'sod' : 'wolf3d');

/** Virtual level file: "W3DM", u8 game (0 wolf3d, 1 sod), u8 index, u16 width, u16 height, name[16], u8 hasPalette,
 * palette[768] (when present), walls and objects planes (u16 each). */
export function packMap(m: WolfMap, game: WolfGame, pal: Uint8Array | null): Uint8Array {
  const n = m.width * m.height, size = 4 + 2 + 4 + 16 + 1 + (pal ? 768 : 0) + n * 4, out = new Uint8Array(size), dv = new DataView(out.buffer);
  out.set([0x57, 0x33, 0x44, 0x4d], 0);
  out[4] = game === 'sod' ? 1 : 0; out[5] = m.index;
  dv.setUint16(6, m.width, true); dv.setUint16(8, m.height, true);
  for (let i = 0; i < 16 && i < m.name.length; i++) out[10 + i] = m.name.charCodeAt(i) & 0xff;
  out[26] = pal ? 1 : 0;
  let p = 27;
  if (pal) { out.set(pal, p); p += 768; }
  for (let i = 0; i < n; i++) dv.setUint16(p + i * 2, m.walls[i]!, true);
  p += n * 2;
  for (let i = 0; i < n; i++) dv.setUint16(p + i * 2, m.objects[i]!, true);
  return out;
}

export function unpackMap(u8: Uint8Array): { map: WolfMap; game: WolfGame; pal: Uint8Array | null } {
  if (u8.length < 27 || u8[0] !== 0x57 || u8[1] !== 0x33 || u8[2] !== 0x44 || u8[3] !== 0x4d) throw new Error('Не карта Wolfenstein 3D (.w3dmap)');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), width = dv.getUint16(6, true), height = dv.getUint16(8, true), n = width * height;
  let name = '';
  for (let i = 0; i < 16 && u8[10 + i]; i++) name += String.fromCharCode(u8[10 + i]!);
  let p = 27, pal: Uint8Array | null = null;
  if (u8[26]) { pal = u8.slice(p, p + 768); p += 768; }
  const walls = new Uint16Array(n), objects = new Uint16Array(n);
  for (let i = 0; i < n; i++) { walls[i] = dv.getUint16(p + i * 2, true); objects[i] = dv.getUint16(p + n * 2 + i * 2, true); }
  return { map: { index: u8[5]!, name, width, height, walls, objects }, game: u8[4] ? 'sod' : 'wolf3d', pal };
}

const bytes = async (f: BlobFile) => new Uint8Array(await f.arrayBuffer());

export async function openGameMaps(file: BlobFile, siblings: readonly BlobFile[]): Promise<Archive | null> {
  if (!isGameMaps(file.name)) return null; // MAPHEAD, VSWAP, VGAGRAPH… share the extension: companions, not archives
  const ext = file.name.replace(/^.*\./, '').toLowerCase(), game = gameOfExt(ext);
  // the same folder first (Spear of Destiny mission packs m1/m2/m3 have files with the same names)
  const dirOf = (f: BlobFile) => { const p = ((f as { webkitRelativePath?: string }).webkitRelativePath || f.name).replace(/\\/g, '/'); return p.slice(0, p.lastIndexOf('/') + 1); };
  const here = dirOf(file);
  const find = (re: RegExp) => {
    const hits = siblings.filter((f) => re.test(f.name.replace(/^.*[\\/]/, '')));
    return hits.find((f) => dirOf(f) === here) ?? hits[0];
  };
  const head = find(new RegExp(`^maphead\\.${ext}$`, 'i'));
  if (!head) throw new Error(`${file.name}: рядом нет MAPHEAD.${ext.toUpperCase()} (оглавление карт)`);
  const maps = readMaps(await bytes(head), await bytes(file));
  if (!maps.length) throw new Error(`${file.name}: карт не найдено`);
  const exe = find(game === 'sod' ? /^spear\.exe$/i : /^wolf3d\.exe$/i);
  const pal = exe ? exePalette(await bytes(exe)) : null;
  const vswap = find(new RegExp(`^vswap\\.${ext}$`, 'i'));
  const entries: Entry[] = maps.map((m) => {
    const data = packMap(m, game, pal);
    return { path: `maps/${String(m.index + 1).padStart(2, '0')} ${m.name.replace(/[\\/]/g, '-')}.w3dmap`.toLowerCase(), size: data.length, read: async () => data };
  });
  if (vswap) entries.push({ path: `vswap.${ext}`, size: vswap.size, read: () => bytes(vswap) });
  return createArchive<Entry>({ name: file.name, kind: 'wolf3d', version: 1, entries, read: (e) => e.read() });
}
