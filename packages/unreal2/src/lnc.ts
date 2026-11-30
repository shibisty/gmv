// Splinter Cell: Double Agent single player (SCDA-Offline): linear load streams. The game was run once per level with
// its file reads recorded; at run time the reads come back in the same order from one stream, so the packages exist
// only as the pieces that were read.
//   .ulnc / .tlnc / .lin — the stream: a short head, then every primitive read as a value followed by a check byte ('X'
//                         in levels, 'K' in textures), file records (a path in a 512-byte UTF-16 buffer), and bulk reads
//                         [u32 start, check, u32 end, check, end − start bytes of the file] (also memory images
//                         between 0xDEADF00F markers);
//   .hlnc / .hln         — the same log without the bulk data: in place of each bulk read, its position in the stream.
// Walking the log, a value equal to the current stream position is such a reference; the pieces between [start, end)
// put back at their offsets rebuild the files (map, static meshes, textures…), which open as ordinary packages
// (v100, licensee 131–166). Bytes never read stay zero.
import { createArchive, readRange } from '@gmvjs/core/archives/common';
import type { Archive, ArchiveEntry, BlobFile } from '@gmvjs/core/types';
import { packageArchive, registerPackage } from './ue2archive';
import { UPackage } from './ue2pkg';

export interface LinearChunk { off: number; src: number; len: number }
export interface LinearFile { path: string; chunks: LinearChunk[]; size: number; /** File size from the record (the value before the path); 0 if unknown. */ declared: number }

const u32 = (b: Uint8Array, o: number): number => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;

/** A UTF-16 path (printable ASCII, ≥ 4 characters, with a dot) starting at o. */
function pathAt(h: Uint8Array, o: number): string | null {
  let s = '';
  for (let k = 0; k < 256 && o + k * 2 + 1 < h.length; k++) {
    const c = h[o + k * 2]!, z = h[o + k * 2 + 1]!;
    if (z !== 0 || c < 0x20 || c > 0x7e) break;
    s += String.fromCharCode(c);
  }
  return s.length >= 4 && s.includes('.') && /^[\w .\\/:-]+$/.test(s) ? s : null;
}

const equal = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Finds needle in the stream from pos on (reading in growing windows); −1 if absent. */
async function findInStream(u: Blob, pos: number, needle: Uint8Array): Promise<number> {
  let win = 1 << 16;
  for (let at = pos; at < u.size; ) {
    const end = Math.min(u.size, at + win), buf = await readRange(u, at, end);
    outer: for (let i = 0; i + needle.length <= buf.length; i++) {
      for (let k = 0; k < needle.length; k++) if (buf[i + k] !== needle[k]) continue outer;
      return at + i;
    }
    if (end >= u.size) break;
    at = end - needle.length + 1;
    win = Math.min(win * 2, 1 << 24);
  }
  return -1;
}

/** Walks the log (h) against the stream (u): the files and the pieces of them that the stream holds. */
export async function scanLinear(h: Uint8Array, u: Blob): Promise<LinearFile[]> {
  if (h.length < 16) throw new Error('Журнал загрузки слишком мал');
  const head = await readRange(u, 0, Math.min(u.size, 64));
  let hdr = -1;
  for (let i = 0; i + 16 <= head.length && hdr < 0; i++) if (equal(head.subarray(i, i + 16), h.subarray(0, 16))) hdr = i;
  if (hdr < 0) throw new Error('Журнал (.hlnc / .hln) не от этого потока');
  const M = h[4]!, files = new Map<string, LinearFile>();
  let cur: LinearFile | null = null, delta = hdr; // stream position = log position + delta
  for (let i = 0; i + 5 <= h.length; ) {
    // a file record: a path right after a check byte
    if (i > 0 && h[i - 1] === M && h[i + 1] === 0 && h[i] !== 0) {
      const p = pathAt(h, i);
      if (p) {
        // the same name with another size is another file (packages differ between builds)
        const key = p.replace(/^(\.\.\\)+/, '').replace(/\\/g, '/'), declared = i >= 5 ? u32(h, i - 5) : 0, id = `${key.toLowerCase()}|${declared}`;
        cur = files.get(id) ?? null;
        if (!cur) files.set(id, (cur = { path: key, chunks: [], size: 0, declared }));
        i += p.length * 2;
        continue;
      }
    }
    if (h[i + 4] !== M || u32(h, i) !== i + delta) { i++; continue; }
    // a reference: the bulk data sits in the stream at this position
    const at = i + delta, next = h.subarray(i + 5, Math.min(h.length, i + 15));
    let len = -1, chunk: LinearChunk | null = null;
    if (i >= 10 && h[i - 1] === M && h[i - 6] === M) {
      const s = u32(h, i - 10), e = u32(h, i - 5);
      if (e > s && at + (e - s) <= u.size) {
        const probe = next.length ? await readRange(u, at + e - s, Math.min(u.size, at + e - s + next.length)) : next;
        if (equal(probe, next)) { len = e - s; chunk = { off: s, src: at, len }; }
      }
    }
    if (len < 0) {
      // a memory image or another unsized read: up to where the log continues
      let k = next.length ? await findInStream(u, at, next) : u.size;
      if (k < 0 && next.length > 5) k = await findInStream(u, at, next.subarray(0, 5));
      if (k < 0) break;
      len = k - at;
    }
    if (chunk && cur) { cur.chunks.push(chunk); cur.size = Math.max(cur.size, chunk.off + chunk.len); }
    delta += len - 5;
    i += 5;
  }
  return [...files.values()].filter((f) => f.chunks.length);
}

let zeros: Blob | null = null;
/** n zero bytes as a Blob (one shared buffer, sliced). */
function zeroBlob(n: number): Blob {
  if (!zeros || zeros.size < n) {
    let z = new Blob([new Uint8Array(1 << 20)]);
    while (z.size < n) z = new Blob([z, z]);
    zeros = z;
  }
  return zeros.slice(0, n);
}

/** A rebuilt file as a Blob: the pieces at their offsets, zeros between them (later pieces win where they overlap). */
export function linearBlob(u: Blob, f: LinearFile): Blob {
  const parts: Blob[] = [];
  let pos = 0;
  for (const c of [...f.chunks].sort((a, b) => a.off - b.off)) {
    const end = c.off + c.len;
    if (end <= pos) continue;
    if (c.off > pos) { parts.push(zeroBlob(c.off - pos)); pos = c.off; }
    parts.push(u.slice(c.src + (pos - c.off), c.src + c.len));
    pos = end;
  }
  return new Blob(parts);
}

const PACKAGE = /\.(u|usx|utx|ukx)$/i;

/**
 * Every stream holds the pieces of a package that its level needed: the same package comes in pieces from several
 * streams (a level, Common.lin, CommonTex.lin). They are pooled by file name, so a package is read through all of them.
 */
interface PoolPart { off: number; len: number; u: Blob; src: number }
interface PoolFile { name: string; size: number; parts: PoolPart[]; opened: boolean; pkg?: UPackage; bytes: number }
const pool = new Map<string, PoolFile>();

async function poolRead(f: PoolFile, s: number, e: number): Promise<Uint8Array> {
  const out = new Uint8Array(Math.max(0, e - s));
  for (const p of f.parts) {
    const a = Math.max(s, p.off), b = Math.min(e, p.off + p.len);
    if (a < b) out.set(await readRange(p.u, p.src + a - p.off, p.src + b - p.off), a - s);
  }
  return out;
}
const poolCovered = (f: PoolFile, s: number, e: number): boolean => {
  // merged intervals over all parts
  const iv = f.parts.map((p) => [p.off, p.off + p.len] as [number, number]).sort((x, y) => x[0] - y[0]);
  let reach = s;
  for (const [a, b] of iv) { if (a > reach) break; reach = Math.max(reach, b); if (reach >= e) return true; }
  return reach >= e;
};

interface LncEntry extends ArchiveEntry { inner?: Archive; e?: ArchiveEntry; map?: Blob }

/** The log next to a stream: X.ulnc / X.tlnc → X.hlnc, Common.lin → Common.hln. */
export function linearLogName(name: string): string { return name.replace(/\.(ulnc|tlnc)$/i, '.hlnc').replace(/\.lin$/i, '.hln'); }

/** A Double Agent stream as an archive: the packages rebuilt from it (their objects) and its maps (.unr entries). */
export async function openLinear(file: BlobFile, siblings: readonly BlobFile[] = []): Promise<Archive> {
  const base = file.name.replace(/^.*[\\/]/, ''), want = linearLogName(base).toLowerCase();
  const log = siblings.find((s) => s.name.replace(/^.*[\\/]/, '').toLowerCase() === want);
  if (!log) throw new Error(`${base}: нет журнала ${linearLogName(base)} рядом (он нужен, чтобы разобрать поток)`);
  const files = await scanLinear(new Uint8Array(await log.arrayBuffer()), file);
  const entries: LncEntry[] = [];
  const touched: PoolFile[] = [];
  for (const f of files) {
    const name = f.path.replace(/^.*\//, '');
    if (/\.unr$/i.test(name)) { entries.push({ path: f.path.toLowerCase(), size: f.size, map: Object.assign(linearBlob(file, f), { name }) }); continue; }
    if (!PACKAGE.test(name)) continue;
    const key = `${name.toLowerCase()}|${f.declared}`;
    let pf = pool.get(key);
    if (!pf) pool.set(key, (pf = { name, size: 0, parts: [], opened: false, bytes: 0 }));
    for (const c of f.chunks) { pf.parts.push({ off: c.off, len: c.len, u: file, src: c.src }); pf.bytes += c.len; }
    pf.size = Math.max(pf.size, f.size);
    touched.push(pf);
  }
  // packages whose header and tables are now in the pool: opened once (later streams add pieces to the same pool)
  for (const pf of touched) {
    if (pf.opened || !poolCovered(pf, 0, 64)) continue;
    try {
      // the name, import and export tables must have been read
      const h = await poolRead(pf, 0, 64), dv = new DataView(h.buffer), x = dv.getUint16(4, true) === 100 && dv.getUint16(6, true) >= 80 ? 4 : 0;
      if (![16, 24, 32].every((k) => { const o = dv.getInt32(k + x, true); return o > 0 && poolCovered(pf, o, Math.min(pf.size, o + 16)); })) continue;
      const f = pf, pkg = await UPackage.open((s, e) => poolRead(f, s, e), f.size, f.name);
      pf.opened = true; pf.pkg = pkg;
      // listed: objects whose data is in the pool so far
      const inner = packageArchive(pkg, f.name, (e) => poolCovered(f, e.offset, e.offset + e.size));
      for (const e of inner.entries) entries.push({ path: e.path, size: e.size, inner, e });
    } catch { /* tables not read yet */ }
  }
  // several builds of a package under one name (different sizes): references go to the one with the most data
  for (const name of new Set(touched.map((t) => t.name.toLowerCase()))) {
    let best: PoolFile | null = null;
    for (const [k, pf] of pool) if (k.startsWith(`${name}|`) && pf.pkg && (!best || pf.bytes > best.bytes)) best = pf;
    if (best?.pkg) registerPackage(best.name, best.pkg);
  }
  const arch = createArchive<LncEntry>({
    name: file.name, kind: 'lnc', version: 1, entries,
    textureKeys: (e) => { const k = e.path.replace(/\.utex$/, ''); return [k, k.slice(k.indexOf('/') + 1)]; },
    keepFirstTextureKey: true,
    read: async (e) => (e.map ? new Uint8Array(await e.map.arrayBuffer()) : e.inner!.read(e.e!)),
  });
  const own = arch.fileOf.bind(arch);
  arch.fileOf = (e) => { const x = e as LncEntry; return x.inner ? x.inner.fileOf(x.e!) : own(e); };
  return arch;
}

/** Whether bytes [s, e) of a pooled package file were read by any opened stream. */
export function linearCovered(fileName: string, s: number, e: number): boolean | null {
  const n = fileName.toLowerCase(), f = [...pool.entries()].find(([k]) => k.startsWith(`${n}|`))?.[1];
  return f ? poolCovered(f, s, e) : null;
}
