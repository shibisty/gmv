// X-Ray archives (.db, .db0…, .xdb): Clear Sky, Call of Pripyat and mods. A file is a chain of chunks [id u32, size u32]:
// 0x29A = the text [header] (CS/CoP), 0 = data, 1 = the file table (flag 0x80000000 = LZHUF-compressed).
// Table record: u16 length, then size, compressed size, CRC, name (no zero), offset in the archive.
// Compressed files (size ≠ compressed size) use LZO1X. Shadow of Chernobyl encrypts the file table; such archives do not open without the key.
// The 2006–2007 builds keep the table open, with another record: name\0, CRC, offset, size, compressed size.
import { normPath } from '@gmvjs/core/binary';
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import { lzhufDecompress } from './lzhuf';
import { lzo1xDecompress } from '@gmvjs/codecs';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import type { SocKey } from './soc-key';

interface DbEntry extends ArchiveEntry { off: number; real: number; packed: number }

const CHUNK_HEADER = 1, COMPRESSED = 0x80000000;

/** Find the file table chunk by walking the chunk headers. */
async function findTable(file: BlobFile): Promise<{ id: number; off: number; size: number } | null> {
  let p = 0;
  for (let n = 0; n < 64 && p + 8 <= file.size; n++) {
    const h = await readRange(file, p, p + 8), dv = new DataView(h.buffer, h.byteOffset, 8);
    const id = dv.getUint32(0, true), size = dv.getUint32(4, true);
    if (p + 8 + size > file.size) return null;
    if ((id & ~COMPRESSED) >>> 0 === CHUNK_HEADER) return { id, off: p + 8, size };
    p += 8 + size;
  }
  return null;
}

/** Parse the (unpacked) file table. */
export function parseDbTable(t: Uint8Array): DbEntry[] {
  const dv = new DataView(t.buffer, t.byteOffset, t.byteLength), out: DbEntry[] = [];
  let q = 0;
  while (q + 2 <= t.length) {
    const bs = dv.getUint16(q, true);
    if (bs < 16 || q + 2 + bs > t.length) throw new Error(`таблица файлов повреждена (смещение ${q})`);
    const real = dv.getUint32(q + 2, true), packed = dv.getUint32(q + 6, true);
    let name = '';
    for (let k = q + 14; k < q + 2 + bs - 4; k++) name += String.fromCharCode(t[k]!);
    const off = dv.getUint32(q + 2 + bs - 4, true);
    q += 2 + bs;
    if (!real && !packed) continue; // folder
    out.push({ path: normPath(name), size: real, off, real, packed });
  }
  return out;
}

/** Shadow of Chernobyl keys found in the user's executables (by file name and size), kept while the page is open. */
const socKeys = new Map<string, SocKey>();
/**
 * Found keys are also stored in the page's localStorage (only on the user's computer): once a key has been
 * found in their XR_3DA.exe, SoC archives open without the exe. Keys are never included in the extension build.
 */
const STORE = 'gmv.xray.socKeys';
function loadStored(): void {
  try {
    const list = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? '[]') as Array<[string, SocKey]>;
    for (const [id, k] of list) if (k && Number.isFinite(k.tableSeed) && Number.isFinite(k.encryptSeed) && Number.isFinite(k.iterations)) socKeys.set(id, k);
  } catch { /* storage unavailable: keys live only while the page is open */ }
}
function saveStored(): void {
  try { globalThis.localStorage?.setItem(STORE, JSON.stringify([...socKeys])); } catch { /* unavailable */ }
}
let storedLoaded = false;
/** Forget found keys, including stored ones (tests, "reset"). */
export const resetSocKeys = (): void => { socKeys.clear(); storedLoaded = true; try { globalThis.localStorage?.removeItem(STORE); } catch { /* unavailable */ } };

/**
 * The file table of the 2006–2007 builds (LocatorAPI.cpp of builds 2559 – 2947, archives made by xrCompress):
 * name\0, u32 CRC, u32 offset, u32 size, u32 compressed size.
 */
export function parseDbTableBuild(t: Uint8Array, fileSize: number): DbEntry[] {
  const dv = new DataView(t.buffer, t.byteOffset, t.byteLength), out: DbEntry[] = [];
  let q = 0;
  while (q < t.length) {
    let name = '';
    while (q < t.length && t[q]) name += String.fromCharCode(t[q++]!);
    q++;
    if (q + 16 > t.length) throw new Error('таблица файлов обрывается');
    const off = dv.getUint32(q + 4, true), real = dv.getUint32(q + 8, true), packed = dv.getUint32(q + 12, true);
    q += 16;
    if (!name || off + packed > fileSize || packed > real * 2 + 64) throw new Error(`запись «${name}» не похожа на таблицу билда`);
    if (!real && !packed) continue; // folder
    out.push({ path: normPath(name), size: real, off, real, packed });
  }
  return out;
}

/** Parse the table: records exist and lie inside the archive (the games' layout, then the one of the 2006–2007 builds). */
function tableEntries(table: Uint8Array, fileSize: number): DbEntry[] | null {
  try { const e = parseDbTable(table); if (e.length && !e.some((x) => x.off + x.packed > fileSize)) return e; } catch { /* another layout */ }
  try { const e = parseDbTableBuild(table, fileSize); return e.length ? e : null; } catch { return null; }
}

export async function openXrayDb(file: BlobFile, siblings: readonly BlobFile[] = []): Promise<Archive> {
  const tab = await findTable(file);
  if (!tab) throw new Error(`${file.name}: не архив X-Ray (нет таблицы файлов)`);
  const raw = await readRange(file, tab.off, tab.off + tab.size);
  let entries: DbEntry[] | null = null;
  try { entries = tableEntries(tab.id & COMPRESSED ? lzhufDecompress(raw) : raw, file.size); } catch { entries = null; }
  if (!entries && tab.id & COMPRESSED) {
    // Shadow of Chernobyl: the table is encrypted; the key is searched for in the XR_3DA.exe selected together with the archives (or in the game folder)
    const { findSocKey, socDecode } = await import('./soc-key');
    const check = (t: Uint8Array) => !!tableEntries(t, file.size);
    if (!storedLoaded) { storedLoaded = true; loadStored(); }
    for (const key of socKeys.values()) {
      try { entries = tableEntries(lzhufDecompress(socDecode(key, raw)), file.size); } catch { entries = null; }
      if (entries) break;
    }
    // XR_3DA.exe (Shadow of Chernobyl) first, then xrEngine.exe (Clear Sky builds of 2008: the key is in the unprotected
    // bin_release_free\xrEngine.exe), protector stubs last
    const rank = (f: BlobFile) => (/xr_3da/i.test(f.name) ? 0 : /xrengine/i.test(f.name) ? (/_free[\\/]/i.test(f.webkitRelativePath || '') ? 1 : 2) : /protect/i.test(f.name) ? 4 : 3);
    const exes = siblings.filter((f) => /\.exe$/i.test(f.name)).sort((a, b) => rank(a) - rank(b));
    const tried: string[] = [];
    for (const exe of entries ? [] : exes) {
      const id = `${exe.name}:${exe.size}`;
      if (socKeys.has(id)) continue;
      let key: SocKey | null = null;
      try { key = findSocKey(new Uint8Array(await exe.arrayBuffer()), raw, check); }
      catch (e) { tried.push(`${exe.webkitRelativePath || exe.name}: ${(e as Error).message}`); continue; }
      if (!key) { tried.push(`${exe.webkitRelativePath || exe.name} (${exe.size} Б) — ключ не найден`); continue; }
      socKeys.set(id, key);
      saveStored();
      entries = tableEntries(lzhufDecompress(socDecode(key, raw)), file.size);
      if (entries) break;
    }
    if (!entries)
      throw new Error(`${file.name}: таблица файлов зашифрована (так у «Тени Чернобыля» и билдов «Чистого неба» 2008 года). Откройте папку игры целиком («Папка игры…») или выберите кнопкой «Открыть .db…» сначала исполняемый файл (bin\\XR_3DA.exe или bin_release_free\\xrEngine.exe), затем архивы — ключ берётся из него. ${tried.length ? `Проверены: ${tried.join('; ')}.` : `Исполняемых файлов игры среди выбранных нет (выбрано файлов: ${siblings.length}).`}`);
  }
  if (!entries) throw new Error(`${file.name}: таблица файлов повреждена.`);
  return createArchive<DbEntry>({
    name: file.name,
    kind: 'xray-db',
    version: 0,
    entries,
    async read(e) {
      const u = await readRange(file, e.off, e.off + e.packed);
      if (e.packed === e.real) return u;
      const out = new Uint8Array(e.real);
      lzo1xDecompress(u, 0, out);
      return out;
    },
  });
}
