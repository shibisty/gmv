// RAR archives (mods, saves, repacks of games): RAR 5 and RAR 4 (2.9/3.x) formats, solid archives and volumes
// (.partN.rar, .rar + .r00…). Written after the format descriptions and the BSD-licensed reader of libarchive; no unRAR code.
// Encrypted archives and files are reported, not read. Files of a solid run are decoded in order; reading the next file
// continues the same decoder.
import { normPath } from '../binary';
import { Rar5Unpacker, type RarSource } from '../codecs/rar5';
import { Rar3Unpacker } from '../codecs/rar3';
import type { Archive, ArchiveEntry, BlobFile } from '../types';
import { createArchive, readRange } from './common';

export const RAR5_MAGIC = [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00];
export const RAR4_MAGIC = [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00];
export const isRar = (h: Uint8Array): boolean => RAR4_MAGIC.slice(0, 6).every((b, i) => h[i] === b) && (h[6] === 0 || (h[6] === 1 && h[7] === 0));

interface Seg { file: BlobFile; off: number; len: number; crc: number | null }
interface RarEntry extends ArchiveEntry {
  size: number;
  segs: Seg[];
  /** 0 — stored; else compressed. */
  method: number;
  /** 5 — RAR 5 algorithm; 29 — RAR 2.9/3.x; 15/20/26 — older. */
  algo: number;
  window: number;
  solid: boolean;
  encrypted: boolean;
  /** Order in the archive (a solid run is decoded in this order). */
  order: number;
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c >>> 0; }
const crcUpdate = (crc: number, u: Uint8Array): number => {
  let c = ~crc;
  for (let i = 0; i < u.length; i++) c = CRC_TABLE[(c ^ u[i]!) & 0xff]! ^ (c >>> 8);
  return ~c >>> 0;
};

const MAX_WINDOW = 256 << 20;

class Head {
  p = 0;
  constructor(readonly u: Uint8Array) {}
  vint(): number {
    let v = 0, m = 1;
    for (let i = 0; i < 10; i++) {
      const b = this.u[this.p++]!;
      v += (b & 0x7f) * m;
      if (!(b & 0x80)) return v;
      m *= 128;
    }
    throw new Error('RAR: неверное число');
  }
  u8(): number { return this.u[this.p++]!; }
  u16(): number { const v = this.u[this.p]! | (this.u[this.p + 1]! << 8); this.p += 2; return v; }
  u32(): number { const v = (this.u[this.p]! | (this.u[this.p + 1]! << 8) | (this.u[this.p + 2]! << 16) | (this.u[this.p + 3]! << 24)) >>> 0; this.p += 4; return v; }
}

const utf8 = new TextDecoder();
let oem: TextDecoder | null | undefined;
const oemName = (b: Uint8Array): string => {
  if (oem === undefined) { try { oem = new TextDecoder('ibm866'); } catch { oem = null; } }
  return b.every((c) => c < 0x80) || !oem ? utf8.decode(b) : oem.decode(b);
};

/** RAR 4 file name: OEM bytes, or a UTF-8 string, or OEM + \0 + RAR's compressed UTF-16. */
function rar4Name(p: Uint8Array, unicode: boolean, unix: boolean): string {
  const z = p.indexOf(0);
  if (!unicode) return unix ? utf8.decode(p) : oemName(p);
  if (z < 0) return utf8.decode(p);
  const end = p.length, out: number[] = [];
  let off = z + 1, flagbits = 0, flagbyte = 0;
  const high = off < end ? p[off++]! : 0;
  while (off < end && out.length < z * 1 + 1024) {
    if (!flagbits) { flagbyte = p[off++]!; flagbits = 8; }
    flagbits -= 2;
    const t = (flagbyte >> flagbits) & 3;
    if (t === 0) { if (off >= end) break; out.push(p[off++]!); }
    else if (t === 1) { if (off >= end) break; out.push((high << 8) | p[off++]!); }
    else if (t === 2) { if (off >= end - 1) break; out.push(p[off]! | (p[off + 1]! << 8)); off += 2; }
    else {
      if (off >= end) break;
      let len = p[off++]!, extra = 0, hi = 0;
      if (len & 0x80) { if (off >= end) break; extra = p[off++]!; hi = high; }
      len = (len & 0x7f) + 2;
      while (len-- > 0) { const cp = out.length; out.push((hi << 8) | ((p[cp]! + extra) & 255)); }
    }
  }
  return String.fromCharCode(...out);
}

async function headerAt(file: BlobFile, pos: number, min: number): Promise<Uint8Array> {
  return readRange(file, pos, Math.min(file.size, pos + min));
}

/** Parse the headers of one volume; split files are joined with `pending` from the previous volume. */
async function parseVolume(file: BlobFile, entries: RarEntry[], state: { pending: RarEntry | null; solid: boolean; volume: boolean; v5: boolean | null }): Promise<void> {
  const sig = await headerAt(file, 0, 8);
  const v5 = sig[6] === 1;
  if (!isRar(sig)) throw new Error(`${file.name}: не RAR`);
  if (state.v5 !== null && state.v5 !== v5) throw new Error(`${file.name}: тома разных версий RAR`);
  state.v5 = v5;
  let pos = v5 ? 8 : 7;
  while (pos + 7 <= file.size) {
    if (v5) {
      const pre = await headerAt(file, pos, 4 + 3);
      const h0 = new Head(pre); h0.p = 4;
      const size = h0.vint(), hlen = h0.p;
      const raw = await headerAt(file, pos, hlen + size);
      const h = new Head(raw); h.p = hlen;
      const type = h.vint(), flags = h.vint();
      const extraSize = flags & 1 ? h.vint() : 0, dataSize = flags & 2 ? h.vint() : 0;
      const bodyEnd = hlen + size, dataOff = pos + bodyEnd;
      if (type === 1) { // main
        const af = h.vint();
        state.volume = (af & 1) !== 0; state.solid = (af & 4) !== 0;
      } else if (type === 4) throw new Error(`${file.name}: RAR с зашифрованными заголовками (нужен пароль) не поддерживается`);
      else if (type === 5) break; // end of archive
      else if (type === 2) {
        const ff = h.vint(), unp = h.vint(); h.vint(); // attributes
        if (ff & 2) h.u32();
        const crc = ff & 4 ? h.u32() : null;
        const ci = h.vint(); h.vint(); // host OS
        const nl = h.vint(), name = utf8.decode(raw.subarray(h.p, h.p + nl)); h.p += nl;
        let encrypted = false, link = false;
        const extraEnd = h.p + extraSize;
        while (h.p < extraEnd) {
          const sz = h.vint(), at = h.p, id = h.vint();
          if (id === 1) encrypted = true;
          if (id === 5) link = true;
          h.p = at + sz;
        }
        const seg: Seg = { file, off: dataOff, len: dataSize, crc };
        if (flags & 8 && state.pending) state.pending.segs.push(seg); // continued from the previous volume
        else if (!(ff & 1) && !link) {
          const e: RarEntry = {
            path: normPath(name.replace(/\\/g, '/')), size: unp, segs: [seg], method: (ci >> 7) & 7, algo: 5,
            window: (ci & 0x3f) === 0 ? 0x20000 * 2 ** ((ci >> 10) & 15) : -1, solid: (ci & 0x40) !== 0, encrypted, order: entries.length,
          };
          entries.push(e);
          state.pending = e;
        }
        if (!(flags & 0x10)) state.pending = null;
      }
      pos = dataOff + dataSize;
    } else {
      const raw0 = await headerAt(file, pos, 7);
      const type = raw0[2]!, flags = raw0[3]! | (raw0[4]! << 8), size = raw0[5]! | (raw0[6]! << 8);
      if (size < 7) throw new Error(`${file.name}: RAR: неверный заголовок`);
      const raw = await headerAt(file, pos, size + 4);
      const h = new Head(raw); h.p = 7;
      let add = flags & 0x8000 ? (raw[7]! | (raw[8]! << 8) | (raw[9]! << 16) | (raw[10]! << 24)) >>> 0 : 0;
      if (type === 0x73) { // main
        state.volume = (flags & 1) !== 0; state.solid = (flags & 8) !== 0;
        if (flags & 0x80) throw new Error(`${file.name}: RAR с зашифрованными заголовками (нужен пароль) не поддерживается`);
      } else if (type === 0x7b) break;
      else if (type === 0x74) {
        let pack = h.u32(), unp = h.u32();
        const host = h.u8(), crc = h.u32(); h.u32();
        const ver = h.u8(), method = h.u8(), nl = h.u16(), attr = h.u32();
        if (flags & 0x100) { pack += h.u32() * 2 ** 32; unp += h.u32() * 2 ** 32; }
        add = pack;
        const name = rar4Name(raw.subarray(h.p, h.p + nl), (flags & 0x200) !== 0, host >= 3 && host <= 5);
        const seg: Seg = { file, off: pos + size, len: pack, crc };
        const dir = (flags & 0xe0) === 0xe0 || (host === 3 && (attr & 0xf000) === 0xa000); // directory or symlink
        if (flags & 1 && state.pending) state.pending.segs.push(seg);
        else if (!dir) {
          const e: RarEntry = {
            path: normPath(name.replace(/\\/g, '/')), size: unp, segs: [seg], method: method === 0x30 ? 0 : method - 0x30, algo: ver,
            window: 0x10000 << ((flags >> 5) & 7), solid: (flags & 0x10) !== 0, encrypted: (flags & 4) !== 0, order: entries.length,
          };
          entries.push(e);
          state.pending = e;
        }
        if (!(flags & 2)) state.pending = null;
      }
      pos += size + add;
    }
  }
}

/** Pack data of an entry as a stream over its volume segments. */
function segSource(segs: Seg[]): RarSource {
  let i = 0, at = 0;
  return {
    async read(n) {
      while (i < segs.length && at >= segs[i]!.len) { i++; at = 0; }
      if (i >= segs.length) return null;
      const s = segs[i]!, k = Math.min(n, s.len - at);
      const b = await readRange(s.file, s.off + at, s.off + at + k);
      at += k;
      return b;
    },
  };
}

export async function openRar(volumes: readonly BlobFile[]): Promise<Archive> {
  const entries: RarEntry[] = [];
  const state = { pending: null as RarEntry | null, solid: false, volume: false, v5: null as boolean | null };
  for (const v of volumes) await parseVolume(v, entries, state);
  const name = volumes[0]!.name;
  const checkCrc = (e: RarEntry, crc: number) => {
    const want = e.segs[e.segs.length - 1]!.crc;
    if (want !== null && want !== crc) throw new Error(`${name}: ${e.path}: контрольная сумма не сошлась (архив повреждён или не хватает томов)`);
  };
  // solid run state: one decoder and the order of the last file it decoded
  let dec: Rar5Unpacker | Rar3Unpacker | null = null, decWindow = 0, last = -1;
  const packed = (e: RarEntry) => e.method !== 0 && e.size > 0;
  const decodeOne = async (e: RarEntry, solid: boolean, keep: boolean): Promise<Uint8Array> => {
    const parts: Uint8Array[] = [];
    let total = 0;
    let crc = 0;
    const emit = (b: Uint8Array) => { crc = crcUpdate(crc, b); total += b.length; if (keep) parts.push(b); };
    try { await dec!.unpackFile(segSource(e.segs), e.size, solid, emit); } catch (err) { dec = null; last = -1; throw err; }
    last = e.order;
    checkCrc(e, crc);
    if (!keep) return new Uint8Array(0);
    if (parts.length === 1) return parts[0]!;
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };
  const read = async (e: RarEntry): Promise<Uint8Array> => {
    if (e.encrypted) throw new Error(`${name}: ${e.path}: файл зашифрован (нужен пароль)`);
    if (!e.size) return new Uint8Array(0);
    if (e.method === 0) {
      const out = new Uint8Array(e.size), src = segSource(e.segs);
      let o = 0;
      for (let b = await src.read(1 << 24); b && o < e.size; b = await src.read(1 << 24)) { out.set(b.subarray(0, e.size - o), o); o += b.length; }
      if (o < e.size) throw new Error(`${name}: ${e.path}: данные обрываются (нет следующего тома?)`);
      checkCrc(e, crcUpdate(0, out));
      return out;
    }
    if (e.algo !== 5 && e.algo < 29) throw new Error(`${name}: ${e.path}: сжатие RAR ${e.algo / 10} (до версии 2.9) не поддерживается`);
    if (e.window < 0) throw new Error(`${name}: ${e.path}: сжатие RAR 7 с большим словарём не поддерживается`);
    // the solid run: from the last non-solid compressed file at or before e
    let start = e.order;
    while (start > 0 && !(packed(entries[start]!) && !entries[start]!.solid)) start--;
    const run = entries.slice(start, e.order + 1).filter(packed);
    const win = Math.max(0x40000, ...run.map((x) => x.window));
    if (win > MAX_WINDOW) throw new Error(`${name}: словарь RAR ${win >> 20} МБ — больше поддерживаемых ${MAX_WINDOW >> 20} МБ`);
    const v5 = e.algo === 5;
    let todo = run;
    if (dec && last >= run[0]!.order && last < e.order && decWindow >= win && v5 === dec instanceof Rar5Unpacker) todo = run.filter((x) => x.order > last);
    else { dec = v5 ? new Rar5Unpacker(win) : new Rar3Unpacker(win); decWindow = win; last = -1; }
    for (const x of todo) {
      if (x.encrypted) throw new Error(`${name}: ${x.path}: файл зашифрован (нужен пароль)`);
      const solid = x !== run[0];
      if (x === e) return decodeOne(x, solid, true);
      await decodeOne(x, solid, false);
    }
    throw new Error(`${name}: ${e.path}: RAR: ошибка порядка распаковки`);
  };
  return createArchive<RarEntry>({ name, kind: 'rar', version: state.v5 ? 5 : 4, entries, read });
}

/** Volumes of a RAR set: name.partN.rar, or name.rar + name.r00, .r01…, in order; the opened file is the first one. */
export function rarVolumes(file: BlobFile, siblings: readonly BlobFile[]): BlobFile[] {
  const low = (s: string) => s.toLowerCase();
  const part = /^(.*)\.part(\d+)\.rar$/i.exec(file.name);
  if (part) {
    const base = low(part[1]!), map = new Map<number, BlobFile>();
    for (const s of [file, ...siblings]) {
      const m = /^(.*)\.part(\d+)\.rar$/i.exec(s.name);
      if (m && low(m[1]!) === base) map.set(+m[2]!, s);
    }
    const first = Math.min(...map.keys()), list: BlobFile[] = [];
    for (let i = first; map.has(i); i++) list.push(map.get(i)!);
    return list;
  }
  const m = /^(.*)\.rar$/i.exec(file.name);
  if (!m) return [file];
  const base = low(m[1]!), map = new Map<number, BlobFile>();
  for (const s of siblings) {
    const k = /^(.*)\.r(\d\d)$/i.exec(s.name);
    if (k && low(k[1]!) === base) map.set(+k[2]!, s);
  }
  const list: BlobFile[] = [file];
  for (let i = 0; map.has(i); i++) list.push(map.get(i)!);
  return list;
}
