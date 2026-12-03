// WAD (Doom, Doom II, Final Doom, the 2024 rerelease, SIGIL, Legacy of Rust): "IWAD"/"PWAD", i32 lump count,
// i32 directory offset; directory entries are i32 offset, i32 size, char name[8].
// Lumps between markers form namespaces: F_START…F_END / FF_START…FF_END (flats), S_/SS_ (sprites), P_/PP_ (patches),
// T_ (Doom 64: wall and floor textures, PNG in the remaster). Doom 64 levels are WADs of their own inside MAP01….
// A map is a marker lump (E1M1, MAP01…) followed by THINGS, LINEDEFS, SIDEDEFS, VERTEXES, SEGS, SSECTORS, NODES,
// SECTORS, REJECT, BLOCKMAP (BEHAVIOR in the Hexen format).
// The archive lists maps/<name>.doommap (a virtual file packing the map lumps) and the other lumps by namespace:
// flats/, sprites/, patches/, lumps/ (".lmp"). Levels take textures from their own WAD first, then from the
// resource WADs of the same name next to it (id1-res.wad, id1-tex.wad for id1.wad) and the IWAD.
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';

export type Namespace = 'flats' | 'sprites' | 'patches' | 'textures' | 'lumps';
export interface Lump { name: string; off: number; size: number }
interface Entry extends ArchiveEntry { read: () => Promise<Uint8Array> }

export const MAP_LUMPS = ['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SEGS', 'SSECTORS', 'NODES', 'SECTORS', 'REJECT', 'BLOCKMAP', 'BEHAVIOR', 'LEAFS', 'LIGHTS', 'MACROS'];
const KEEP = new Set(['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SEGS', 'SSECTORS', 'NODES', 'SECTORS', 'BEHAVIOR', 'LEAFS', 'LIGHTS']);

/** A WAD opened as an archive: what levels need to find their textures. */
export interface WadInfo {
  archive: Archive;
  name: string;
  /** Folder of the file ("Game folder" relative path), for picking resource WADs next to it. */
  dir: string;
  iwad: boolean;
  maps: string[];
  /** Upper-case lump name → the last lump with that name in a namespace (as W_GetNumForName finds it). */
  ns: Record<Namespace, Map<string, Lump>>;
  /** Sprite lump names (for the frame and rotation lookup). */
  spriteNames: string[];
  /** Doom 64: the lumps between T_START and T_END in order (levels refer to them by a hash of the name). */
  textureNames: string[];
  read(l: Lump): Promise<Uint8Array>;
}

const WADS = new WeakMap<Archive, WadInfo>();
export const wadInfo = (a: Archive | undefined | null): WadInfo | null => (a ? WADS.get(a) ?? null : null);

export const isMapName = (n: string) => /^(E\dM\d+|MAP\d\d+)$/.test(n);
const lumpName = (u8: Uint8Array, o: number) => { let s = ''; for (let i = 0; i < 8 && u8[o + i]; i++) s += String.fromCharCode(u8[o + i]!); return s.toUpperCase(); };

export function readDirectory(head: Uint8Array, dir: Uint8Array): { iwad: boolean; lumps: Lump[] } {
  const tag = String.fromCharCode(head[0]!, head[1]!, head[2]!, head[3]!);
  if (tag !== 'IWAD' && tag !== 'PWAD') throw new Error('не WAD (нет сигнатуры IWAD / PWAD)');
  const dv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), lumps: Lump[] = [];
  for (let o = 0; o + 16 <= dir.length; o += 16) lumps.push({ off: dv.getInt32(o, true), size: dv.getInt32(o + 4, true), name: lumpName(dir, o + 8) });
  return { iwad: tag === 'IWAD', lumps };
}

/** Namespaces by marker lumps; map lumps are left out. */
export interface MapLumps { name: string; lumps: Lump[]; /** Doom 64: the level is a WAD of its own inside this lump. */ nested?: Lump }

export function classify(lumps: readonly Lump[]): { maps: MapLumps[]; ns: Record<Namespace, Map<string, Lump>>; textureNames: string[] } {
  const ns: Record<Namespace, Map<string, Lump>> = { flats: new Map(), sprites: new Map(), patches: new Map(), textures: new Map(), lumps: new Map() };
  const maps: MapLumps[] = [], textureNames: string[] = [];
  let cur: Namespace = 'lumps';
  for (let i = 0; i < lumps.length; i++) {
    const l = lumps[i]!, n = l.name;
    if (isMapName(n) || (l.size === 0 && lumps[i + 1]?.name === 'THINGS')) {
      const own: Lump[] = [];
      while (i + 1 < lumps.length && MAP_LUMPS.includes(lumps[i + 1]!.name)) own.push(lumps[++i]!);
      if (own.some((x) => x.name === 'THINGS')) { maps.push({ name: n, lumps: own }); continue; }
      if (l.size >= 12 && isMapName(n)) { maps.push({ name: n, lumps: [], nested: l }); continue; }
    }
    const m = /^([FSPT])\d?\1?_(START|END)$/.exec(n);
    if (m) { cur = m[2] === 'END' ? 'lumps' : m[1] === 'F' ? 'flats' : m[1] === 'S' ? 'sprites' : m[1] === 'T' ? 'textures' : 'patches'; continue; }
    if (cur === 'textures') textureNames.push(n);
    if (l.size === 0) continue;
    if (cur !== 'textures' || !ns.textures.has(n)) ns[cur].set(n, l);
  }
  return { maps, ns, textureNames };
}

/** Virtual map file: "DMAP", u8 name length, name, u8 lump count, then per lump name[8], u32 size, data. */
export function packMap(name: string, lumps: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const size = 6 + name.length + lumps.reduce((n, l) => n + 12 + l.data.length, 0), out = new Uint8Array(size), dv = new DataView(out.buffer);
  out.set([0x44, 0x4d, 0x41, 0x50], 0);
  out[4] = name.length;
  for (let i = 0; i < name.length; i++) out[5 + i] = name.charCodeAt(i);
  let p = 5 + name.length;
  out[p++] = lumps.length;
  for (const l of lumps) {
    for (let i = 0; i < 8; i++) out[p + i] = i < l.name.length ? l.name.charCodeAt(i) : 0;
    dv.setUint32(p + 8, l.data.length, true);
    out.set(l.data, p + 12);
    p += 12 + l.data.length;
  }
  return out;
}

export function unpackMap(u8: Uint8Array): { name: string; lumps: Map<string, Uint8Array> } {
  if (u8.length < 6 || u8[0] !== 0x44 || u8[1] !== 0x4d || u8[2] !== 0x41 || u8[3] !== 0x50) throw new Error('Не карта Doom (.doommap)');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = u8[4]!;
  let name = '';
  for (let i = 0; i < n; i++) name += String.fromCharCode(u8[5 + i]!);
  let p = 5 + n;
  const count = u8[p++]!, lumps = new Map<string, Uint8Array>();
  for (let k = 0; k < count && p + 12 <= u8.length; k++) {
    const ln = lumpName(u8, p), size = dv.getUint32(p + 8, true);
    lumps.set(ln, u8.subarray(p + 12, p + 12 + size));
    p += 12 + size;
  }
  return { name, lumps };
}

const dirOf = (f: BlobFile) => { const p = ((f as { webkitRelativePath?: string }).webkitRelativePath || f.name).replace(/\\/g, '/'); return p.slice(0, p.lastIndexOf('/') + 1).toLowerCase(); };
const EXT: Record<Namespace, string> = { flats: 'flat', sprites: 'lmp', patches: 'lmp', textures: 'lmp', lumps: 'lmp' };

export async function openWad(file: BlobFile): Promise<Archive> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head.length < 12) throw new Error(`${file.name}: слишком короткий для WAD`);
  const hv = new DataView(head.buffer), count = hv.getInt32(4, true), dirOff = hv.getInt32(8, true);
  if (count < 0 || dirOff < 12 || dirOff + count * 16 > file.size) throw new Error(`${file.name}: повреждённый каталог WAD`);
  const { iwad, lumps } = readDirectory(head, await readRange(file, dirOff, dirOff + count * 16));
  const { maps, ns, textureNames } = classify(lumps);
  const read = (l: Lump) => readRange(file, l.off, l.off + l.size);
  const entries: Entry[] = [];
  for (const m of [...maps].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))) {
    if (m.nested) {
      // Doom 64: MAP01… is a WAD holding the level's lumps
      const nested = m.nested;
      entries.push({ path: `maps/${m.name.toLowerCase()}.doommap`, size: nested.size, read: async () => {
        const u8 = await read(nested), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        const count = dv.getInt32(4, true), off = dv.getInt32(8, true);
        const inner = readDirectory(u8.subarray(0, 12), u8.subarray(off, off + count * 16)).lumps.filter((l) => KEEP.has(l.name));
        return packMap(m.name, inner.map((l) => ({ name: l.name, data: u8.subarray(l.off, l.off + l.size) })));
      } });
      continue;
    }
    const own = m.lumps.filter((l) => KEEP.has(l.name));
    entries.push({ path: `maps/${m.name.toLowerCase()}.doommap`, size: own.reduce((n, l) => n + l.size, 0),
      read: async () => packMap(m.name, await Promise.all(own.map(async (l) => ({ name: l.name, data: await read(l) })))) });
  }
  for (const k of ['flats', 'sprites', 'patches', 'textures', 'lumps'] as Namespace[])
    for (const [n, l] of ns[k]) entries.push({ path: `${k}/${n.toLowerCase()}.${EXT[k]}`, size: l.size, read: () => read(l) });
  const archive = createArchive<Entry>({ name: file.name, kind: 'doom-wad', version: iwad ? 1 : 2, entries, read: (e) => e.read() });
  WADS.set(archive, { archive, name: file.name.replace(/^.*[\\/]/, '').toLowerCase(), dir: dirOf(file), iwad, maps: maps.map((m) => m.name), ns,
    spriteNames: [...ns.sprites.keys()], textureNames, read });
  return archive;
}

/**
 * The WADs a level of `own` takes its textures, flats, sprites and palette from, in lookup order: the level's own WAD,
 * its resource WADs (PWADs without levels named "<own>-*.wad" in the same folder, id24res.wad), then the IWAD of
 * its kind (E1M1… → the one with episodes, MAP01… → doom2.wad first), preferably from the same folder; then, for names
 * still missing, the other PWADs without levels in the same folder.
 */
export function wadChain(own: WadInfo, all: readonly WadInfo[], mapName: string): WadInfo[] {
  const chain = [own];
  if (own.iwad) return chain;
  const base = own.name.replace(/\.wad$/, '');
  for (const w of all)
    if (w !== own && !w.iwad && !w.maps.length && w.dir === own.dir && (w.name.startsWith(base + '-') || w.name === 'id24res.wad')) chain.push(w);
  const episodes = /^E\d/.test(mapName);
  const iwads = all.filter((w) => w.iwad && w.maps.some((m) => (episodes ? /^E\d/.test(m) : /^MAP/.test(m))));
  const rank = (w: WadInfo) => (w.dir === own.dir ? 0 : 2) + (episodes ? (w.name === 'doom.wad' || w.name === 'doomu.wad' ? 0 : 1) : w.name === 'doom2.wad' ? 0 : 1);
  const iwad = iwads.sort((a, b) => rank(a) - rank(b))[0];
  if (iwad) chain.push(iwad);
  // last resort: the other level-less PWADs of the folder (resource packs not named after the level's WAD)
  for (const w of all) if (!chain.includes(w) && !w.iwad && !w.maps.length && w.dir === own.dir) chain.push(w);
  return chain;
}
