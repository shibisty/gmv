// Avatar: The Game (2009, Dunia "Jade"): Data_Win32/*.pak archives — "PAK!", u32 version 4, u32 offset of the table of contents,
// u32 0; the file data follows from offset 16. Table of contents (at the end of the file): zlib streams of 64 KB of table each
// and their offsets (inflateToc).
// Unpacked table: u8 1, u32 record count, then per record: u32 offset, u32 unpacked size, u32 name hash (CRC-32 of the lower-case
// path, as in Far Cry 2), i32 first chunk size and ceil(size / 64 KB) − 1 more i32 chunk sizes. A file is split into 64 KB chunks,
// each LZO1X-compressed (positive size) or stored (negative size: −size bytes as is). Then the names, in record order:
// u64 FILETIME, u8 length, the path (backslashes).
import { lzo1xDecompress } from '@gmvjs/codecs';
import { inflateZlib } from '@gmvjs/core/codecs/zlib';
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { duniaHash, LEVEL_MARK, type DuniaArchiveApi, type DuniaWorld, type FatRef, type LevelSpec } from './fat';

export const PAK_CHUNK = 0x10000;

export interface PakEntry { hash: number; size: number; off: number; chunks: Int32Array; name?: string }

export const isAvatarPak = (h: Uint8Array) => h.length >= 8 && h[0] === 0x50 && h[1] === 0x41 && h[2] === 0x4b && h[3] === 0x21 && h[4] === 4;

/** Packed (stored on disk) size of a record. */
export const pakPackedSize = (e: PakEntry) => { let s = 0; for (const c of e.chunks) s += Math.abs(c); return s; };

/**
 * Unpack the table: t = the table area from its offset to the end of the file. u32 packed size S, zlib streams, then at S:
 * u32 count N, u32 0, then N stream offsets (relative to the table, top bit set) interleaved with N − 1 unpacked end offsets;
 * the last offset is S itself.
 */
async function inflateToc(t: Uint8Array): Promise<Uint8Array> {
  const dv = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const S = dv.getUint32(0, true);
  if (S + 8 > t.length) throw new Error('Avatar .pak: оглавление обрезано');
  const N = dv.getUint32(S, true), offs: number[] = [];
  for (let i = 0, p = S + 8; i < N && p + 4 <= t.length; i++, p += 8) offs.push(dv.getUint32(p, true) & 0x7fffffff);
  if (offs.length < 2 || offs[0]! < 4 || offs.some((o, i) => o > S || (i > 0 && o <= offs[i - 1]!))) throw new Error('Avatar .pak: неизвестный конец оглавления');
  const parts = await Promise.all(offs.slice(0, -1).map((o, i) => inflateZlib(t.subarray(o, offs[i + 1]))));
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of parts) { out.set(x, o); o += x.length; }
  return out;
}

/** Parse an unpacked table of contents. */
export function parsePakToc(u: Uint8Array): PakEntry[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 5 || u[0] !== 1) throw new Error('Avatar .pak: неизвестное оглавление');
  const n = dv.getUint32(1, true);
  const out: PakEntry[] = [];
  let p = 5;
  for (let i = 0; i < n; i++) {
    if (p + 16 > u.length) throw new Error('Avatar .pak: оглавление обрезано');
    const off = dv.getUint32(p, true), size = dv.getUint32(p + 4, true), hash = dv.getUint32(p + 8, true);
    const k = Math.max(1, Math.ceil(size / PAK_CHUNK));
    const chunks = new Int32Array(k);
    chunks[0] = dv.getInt32(p + 12, true);
    p += 16;
    for (let j = 1; j < k; j++) { chunks[j] = dv.getInt32(p, true); p += 4; }
    out.push({ hash, size, off, chunks });
  }
  const td = new TextDecoder('latin1');
  for (let i = 0; i < n && p + 9 <= u.length; i++) {
    const L = u[p + 8]!;
    out[i]!.name = td.decode(u.subarray(p + 9, p + 9 + L));
    p += 9 + L;
  }
  return out;
}

/** Read and parse the table of contents of a .pak. */
export async function readPakToc(f: BlobFile): Promise<PakEntry[]> {
  const h = await readRange(f, 0, 16);
  if (!isAvatarPak(h)) throw new Error(`${f.name}: не архив Avatar (нет «PAK!» v4)`);
  const at = new DataView(h.buffer, h.byteOffset, 16).getUint32(8, true);
  return parsePakToc(await inflateToc(await readRange(f, at, f.size)));
}

/** Unpack a record; head: only the first head bytes (decodes only the chunks needed). */
export async function readPakEntry(f: BlobFile, e: PakEntry, head = 0): Promise<Uint8Array> {
  const want = head ? Math.min(head, e.size) : e.size;
  const out = new Uint8Array(want);
  const nk = Math.min(e.chunks.length, Math.ceil(want / PAK_CHUNK) || 1);
  let packed = 0;
  for (let j = 0; j < nk; j++) packed += Math.abs(e.chunks[j]!);
  const src = await readRange(f, e.off, e.off + packed);
  let s = 0, o = 0;
  for (let j = 0; j < nk && o < want; j++) {
    const c = e.chunks[j]!, len = Math.min(PAK_CHUNK, e.size - j * PAK_CHUNK);
    if (c < 0) {
      out.set(src.subarray(s, s + Math.min(-c, want - o)), o);
      s += -c;
    } else {
      const buf = want - o >= len ? out.subarray(o, o + len) : new Uint8Array(len);
      lzo1xDecompress(src.subarray(s, s + c), 0, buf);
      if (buf.buffer !== out.buffer || buf.byteOffset !== out.byteOffset + o) out.set(buf.subarray(0, want - o), o);
      s += c;
    }
    o += len;
  }
  return out;
}

const PAK_RE = /\.pak$/i;
/** Sound, localized sound and compiled shaders: no models or textures inside. */
const SKIP_RE = /^(sound(_[a-z]+)?|shadersobj)\.pak$/i;
/** Order: data first, localization, the patch last (overrides). */
const rank = (name: string) => (/^patch\.pak$/i.test(name) ? 3 : /^data\.pak$/i.test(name) ? 0 : 1);

interface AvatarEntry extends ArchiveEntry { pe: PakEntry; file: BlobFile; text?: string; ref?: FatRef }

/** All Avatar .pak files of the selection (or the game folder) as one archive; opened via the first. */
export async function openAvatarArchive(file: BlobFile, siblings: readonly BlobFile[]): Promise<Archive | null> {
  const paks = siblings.filter((f) => PAK_RE.test(f.name) && !SKIP_RE.test(f.name));
  if (!paks.includes(file)) paks.push(file);
  paks.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
  if (paks[0] !== file) return null; // the other .pak files are already part of the archive
  const byHash = new Map<number, AvatarEntry>();
  for (const f of paks) {
    let toc: PakEntry[];
    try { toc = await readPakToc(f); } catch (e) { if (f === file) throw e; continue; }
    for (const pe of toc) {
      const path = (pe.name ?? `#${pe.hash.toString(16).padStart(8, '0')}`).replace(/\\/g, '/').toLowerCase();
      byHash.set(pe.hash, { path, size: pe.size, pe, file: f });
    }
  }
  // high-quality texture: the top level lives separately in "<name>_mip0.xbt" (a full XBT), as in Far Cry 2 — the entry reads it
  for (const [h, e] of byHash) {
    if (!e.path.endsWith('.xbt') || e.path.endsWith('_mip0.xbt')) continue;
    const hd = byHash.get(duniaHash(e.path.replace(/\.xbt$/, '_mip0.xbt')));
    if (hd && hd.pe.size > 0) byHash.set(h, { path: e.path, size: hd.size, pe: hd.pe, file: hd.file });
  }
  const byHashOf = (p: string) => byHash.get(duniaHash(p)) ?? null;
  const refOf = (e: AvatarEntry): FatRef => (e.ref ??= { fe: { hash: e.pe.hash, size: e.pe.size, scheme: 2, csize: pakPackedSize(e.pe), off: e.pe.off, chunks: e.pe.chunks }, dat: e.file });
  // worlds: worlds/<world>/generated/<world>.game.xml; its maps (levels/<map>.nomad) become virtual level files
  const worlds = new Map<string, DuniaWorld>();
  for (const e of byHash.values()) {
    const m = /^worlds\/([^/]+)\/generated\/([^/]+)\.game\.xml$/.exec(e.path);
    if (!m || m[1] !== m[2]) continue;
    const gameXml = refOf(e);
    worlds.set(m[1]!, { name: m[1]!, gameXml, dat: e.file, end: 0, files: () => [] });
  }
  const levelEntries: AvatarEntry[] = [];
  await Promise.all([...worlds.values()].map(async (w) => {
    let maps: Array<{ dir: string; x: number; y: number; cx: number; cy: number }> = [];
    try {
      const { xmlElements } = await import('./rml');
      for (const el of xmlElements(await readPakEntry(w.dat, byHash.get(w.gameXml.fe.hash)!.pe))) {
        if (el.name !== 'Map' || !el.attrs.Name) continue;
        const dir = el.attrs.Name.replace(/\\/g, '/').toLowerCase().split('/').slice(0, -1).join('/');
        maps.push({ dir, x: +el.attrs.SectorOffsetX! || 0, y: +el.attrs.SectorOffsetY! || 0, cx: +el.attrs.CountX! || 0, cy: +el.attrs.CountY! || 0 });
      }
    } catch { maps = []; }
    for (const m of maps) {
      if (m.cx <= 0 || m.cy <= 0 || !/^levels\/[^/]+$/.test(m.dir)) continue;
      const map = m.dir.slice('levels/'.length);
      const spec: LevelSpec = { world: w.name, name: map, x0: m.x, y0: m.y, w: m.cx, h: m.cy, game: 'avatar', map: m.dir };
      const text = LEVEL_MARK + JSON.stringify(spec);
      const path = maps.length > 1 ? `worlds/${w.name}/${map}.avlevel` : `worlds/${w.name}/${w.name}.avlevel`;
      levelEntries.push({ path, size: text.length, pe: byHash.get(w.gameXml.fe.hash)!.pe, file: w.dat, text });
    }
  }));
  // assembled characters: archetypes with a character/creature kit in the entity library (one library is enough)
  const libs = [...byHash.values()].filter((e) => /^worlds\/[^/]+\/generated\/entitylibrary_full\.fcb$/.test(e.path)).sort((a, b) => a.path.localeCompare(b.path));
  if (libs[0]) {
    try {
      const { kitCharacters, KIT_MARK } = await import('./kit');
      const seen = new Set<string>();
      for (const c of kitCharacters(await readPakEntry(libs[0].file, libs[0].pe))) {
        const kit = c.kit.split('\\').pop()!.replace(/\.xml$/i, '').toLowerCase();
        const path = `characters/${kit}/${c.name.replace(/[\\/:*?"<>|]/g, '_').toLowerCase()}.avchar`;
        if (seen.has(path)) continue;
        seen.add(path);
        const text = KIT_MARK + JSON.stringify(c);
        levelEntries.push({ path, size: text.length, pe: libs[0].pe, file: libs[0].file, text });
      }
    } catch { /* no characters */ }
  }
  const levelIndex = new Map(levelEntries.map((e) => [e.path, e]));
  const entries = [...levelEntries, ...byHash.values()].sort((a, b) => a.path.localeCompare(b.path));
  const api: DuniaArchiveApi = {
    duniaWorld: (name) => worlds.get(name.toLowerCase()) ?? null,
    duniaWorlds: () => [...worlds.values()],
    datRefs: () => [],
    readRef: (r, head) => readPakEntry(r.dat, { hash: r.fe.hash, size: r.fe.size, off: r.fe.off, chunks: r.fe.chunks! }, head),
    refByHash: (h) => { const e = byHash.get(h >>> 0); return e ? refOf(e) : undefined; },
    nameOfHash: (h) => byHash.get(h >>> 0)?.pe.name,
    refByPath: (p) => { const e = byHashOf(p); return e ? refOf(e) : undefined; },
  };
  const arc = createArchive<AvatarEntry>({
    name: paks.length > 1 ? `${paks[0]!.name} … (${paks.length} .pak)` : file.name,
    kind: 'avatar-pak',
    version: 4,
    entries,
    lookup: (p) => levelIndex.get(p.replace(/\\/g, '/').toLowerCase()) ?? byHashOf(p),
    read: (e) => (e.text !== undefined ? Promise.resolve(new TextEncoder().encode(e.text)) : readPakEntry(e.file, e.pe)),
    findTexture: (p) => (/\.xbt$/i.test(p) ? byHashOf(p) : null),
  });
  return Object.assign(arc, api);
}
