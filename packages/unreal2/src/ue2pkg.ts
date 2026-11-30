// Unreal Engine 2 packages (.usx, .utx, .ukx, .unr, .u): header, name, import and export tables, object properties.
// Lineage II encrypts packages: a UTF-16 "Lineage2VerNNN" header (28 bytes), then a single-byte XOR: Ver111 = 0xAC,
// Ver121 = a byte that depends on the file name but is recovered from the package signature 0x9E2A83C1 (first byte C1).
// RSA encryption (Ver41x, late chronicles) is not supported.

export const UE_PKG_MAGIC = 0x9e2a83c1;

/** Lineage2VerNNN → number or 0. */
export function l2Version(u: Uint8Array): number {
  if (u.length < 28) return 0;
  let s = '';
  for (let i = 0; i < 28; i += 2) s += String.fromCharCode(u[i]! | (u[i + 1]! << 8));
  const m = /^Lineage2Ver(\d{3})$/.exec(s);
  return m ? +m[1]! : 0;
}

/** Decrypt a Lineage II package (or return the package itself if it is not encrypted). */
export function decodeL2(u: Uint8Array, name = ''): Uint8Array {
  const v = l2Version(u);
  if (!v) return u;
  let key: number;
  if (v === 111) key = 0xac;
  else if (v >= 120 && v <= 121) key = u[28]! ^ 0xc1;
  else throw new Error(`${name || 'Файл'}: шифрование Lineage2Ver${v} (RSA поздних хроник) не поддерживается — откройте файлы клиента Prelude/C1–C4 или распакуйте пакет утилитой (l2encdec).`);
  const out = new Uint8Array(u.length - 28);
  for (let i = 0; i < out.length; i++) out[i] = u[28 + i]! ^ key;
  return out;
}

/**
 * Ubisoft's later UE2.5 branch (Chaos Theory Versus v175, Double Agent multiplayer v174–275): every name reference is
 * followed by a compact hash of the name. Only v175 also XORs name and string characters with their file offset.
 */
export const hashedNames = (ver: number): boolean => ver >= 174 && ver <= 290;

export class UReader {
  dv: DataView;
  pos = 0;
  /** File offset of u8[0] (Chaos Theory Versus strings are XORed with the low byte of their offset). */
  base = 0;
  constructor(public u8: Uint8Array, public ver = 0, public lic = 0) { this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  need(n: number): void { if (this.pos + n > this.u8.length || n < 0) throw new Error(`Unreal: чтение за концом данных (${this.pos}+${n} > ${this.u8.length})`); }
  u8v(): number { this.need(1); return this.u8[this.pos++]!; }
  u16(): number { this.need(2); const v = this.dv.getUint16(this.pos, true); this.pos += 2; return v; }
  i16(): number { this.need(2); const v = this.dv.getInt16(this.pos, true); this.pos += 2; return v; }
  i32(): number { this.need(4); const v = this.dv.getInt32(this.pos, true); this.pos += 4; return v; }
  u32(): number { this.need(4); const v = this.dv.getUint32(this.pos, true); this.pos += 4; return v; }
  f32(): number { this.need(4); const v = this.dv.getFloat32(this.pos, true); this.pos += 4; return v; }
  /** FCompactIndex: a sign and 6 bits in the first byte, then 7 bits each. */
  idx(): number {
    let b = this.u8v();
    const neg = b & 0x80;
    let v = b & 0x3f;
    if (b & 0x40) {
      let shift = 6;
      for (let i = 0; i < 4; i++) { b = this.u8v(); v |= (b & 0x7f) << shift; shift += 7; if (!(b & 0x80)) break; }
    }
    return neg ? -v : v;
  }
  vec(): [number, number, number] { return [this.f32(), this.f32(), this.f32()]; }
  /** Null-terminated string (names of packages before version 64). */
  cstr(): string { let e = this.pos; while (e < this.u8.length && this.u8[e]) e++; if (e >= this.u8.length) this.need(e - this.pos + 1); const s = new TextDecoder('latin1').decode(this.u8.subarray(this.pos, e)); this.pos = e + 1; return s; }
  /** Name table entry: before version 64 a null-terminated string, then a compact-length FString; flags follow. */
  name(ver: number, lic = 0, base = 0): string {
    // Chaos Theory Versus (v175): name characters XOR the low byte of their file offset (base = file offset of u8[0])
    if (ver === 175) {
      const n = this.idx(); this.need(Math.max(0, n));
      let s = '';
      for (let i = 0; i < n - 1; i++) s += String.fromCharCode(this.u8[this.pos + i]! ^ ((base + this.pos + i) & 0xff));
      this.pos += Math.max(0, n); this.u32(); return s;
    }
    // Splinter Cell: Chaos Theory (v100, licensee ≥ 85): a byte length, the characters and a null
    if (ver === 100 && lic >= 85) { const n = this.u8v(); this.need(n + 1); const s = new TextDecoder('latin1').decode(this.u8.subarray(this.pos, this.pos + n)); this.pos += n + 1; this.u32(); return s; }
    const s = ver && ver < 64 ? this.cstr() : this.str(); this.u32(); return s;
  }
  /** LEAD name table entry: compact length and the characters (no null, no flags). */
  leadName(prefixed = false): string { if (prefixed) this.u32(); const n = this.idx(); this.need(Math.max(0, n)); const s = new TextDecoder('latin1').decode(this.u8.subarray(this.pos, this.pos + n)); this.pos += Math.max(0, n); return s; }
  /** FName index (Chaos Theory Versus: followed by a compact hash of the name). */
  nidx(): number { const i = this.idx(); if (hashedNames(this.ver)) this.idx(); return i; }
  /** FString: compact length (negative = UTF-16), null-terminated. */
  str(): string {
    const n = this.idx();
    if (!n) return '';
    if (n > 0 && this.ver === 175) {
      this.need(n); let s = '';
      for (let i = 0; i < n - 1; i++) s += String.fromCharCode(this.u8[this.pos + i]! ^ ((this.base + this.pos + i) & 0xff));
      this.pos += n; return s;
    }
    if (n > 0) { this.need(n); const s = new TextDecoder('latin1').decode(this.u8.subarray(this.pos, this.pos + n - 1)); this.pos += n; return s; }
    const m = -n; this.need(m * 2);
    let s = '';
    for (let i = 0; i < m - 1; i++) s += String.fromCharCode(this.dv.getUint16(this.pos + i * 2, true));
    this.pos += m * 2;
    return s;
  }
  bytes(n: number): Uint8Array { this.need(n); const b = this.u8.subarray(this.pos, this.pos + n); this.pos += n; return b; }
  /** TArray: a compact count and the elements. */
  arr<T>(fn: (r: UReader) => T, max = 1 << 24): T[] {
    const n = this.idx();
    if (n < 0 || n > max) throw new Error(`Unreal: неверная длина массива ${n} @${this.pos}`);
    const out: T[] = new Array(n);
    for (let i = 0; i < n; i++) out[i] = fn(this);
    return out;
  }
}

export interface UImport { classPackage: string; className: string; outer: number; name: string }
export interface UExport { classIndex: number; superIndex: number; outer: number; name: string; flags: number; size: number; offset: number; className: string }

/** Read a decrypted range [off, end) of the package (offsets exclude the Lineage header). */
export type RangeReader = (off: number, end: number) => Promise<Uint8Array>;

/** Package access by ranges: a single-byte XOR allows decrypting any piece separately. */
export function packageRanges(read: (off: number, end: number) => Promise<Uint8Array>, head: Uint8Array, name = ''): { size: (n: number) => number; read: RangeReader } {
  const v = l2Version(head), skip = v ? 28 : 0;
  let key = 0;
  if (v === 111) key = 0xac;
  else if (v >= 120 && v <= 121) key = head[28]! ^ 0xc1;
  else if (v) decodeL2(head, name); // throws a clear error
  return {
    size: (n) => n - skip,
    read: async (off, end) => { const u = await read(off + skip, end + skip); if (!key) return u; const o = new Uint8Array(u.length); for (let i = 0; i < u.length; i++) o[i] = u[i]! ^ key; return o; },
  };
}

/**
 * Chaos Theory Versus compressed packages (`Maps/*.sdc`, `Textures/*-i.utc`): zlib chunks, each [u32 unpacked size,
 * u32 packed size, zlib stream]. True for such a header (no package signature, a zlib stream at offset 8).
 */
export const isSdc = (h: Uint8Array): boolean => h.length >= 10 && !(h[0] === 0xc1 && h[1] === 0x83 && h[2] === 0x2a && h[3] === 0x9e) && h[8] === 0x78 && ((h[8]! << 8) | h[9]!) % 31 === 0;
export async function unpackSdc(u8: Uint8Array, name = ''): Promise<Uint8Array> {
  const { inflateZlib } = await import('@gmvjs/core/codecs/zlib');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), parts: Uint8Array[] = [];
  let p = 0, total = 0;
  while (p + 8 <= u8.length) {
    const us = dv.getUint32(p, true), cs = dv.getUint32(p + 4, true);
    if (p + 8 + cs > u8.length) throw new Error(`${name}: повреждённый сжатый пакет`);
    const d = await inflateZlib(u8.subarray(p + 8, p + 8 + cs));
    if (d.length !== us) throw new Error(`${name}: неверный размер сжатого блока`);
    parts.push(d); total += d.length; p += 8 + cs;
  }
  const out = new Uint8Array(total); let o = 0;
  for (const d of parts) { out.set(d, o); o += d.length; }
  return out;
}

/**
 * Splinter Cell: Conviction (LEAD) package: v100, licensee 85–95, names without the null and flags of Chaos Theory —
 * after the first name comes the length of the next one, not a zero.
 */
export function isLeadPackage(ver: number, lic: number, names: Uint8Array): boolean {
  // Splinter Cell: Blacklist (v102, licensee 100–116)
  if (ver === 102 && lic >= 100 && lic <= 130) return true;
  if (ver !== 100 || lic < 80 || lic > 95 || names.length < 2) return false;
  const n = names[0]!;
  return n > 0 && n < 64 && names.length > n + 1 && names[n + 1] !== 0;
}

/** Splinter Cell: Chaos Theory packages (v100, licensee ≥ 83) have one more i32 before the package flags. */
const scxHeader = (ver: number, lic: number): boolean => ver === 100 && lic >= 83;
/** LEAD packages (Conviction v100 lic 80–95, Blacklist v102) have the same extra i32 before the flags. */
const leadHeader = (ver: number, lic: number): boolean => (ver === 100 && lic >= 80) || (ver === 102 && lic >= 100 && lic <= 130);
/** Blacklist, licensee ≥ 115: every name of the table is preceded by a u32 (0). */
const leadNamePrefix = (ver: number, lic: number): boolean => ver === 102 && lic >= 115;
/**
 * Package version: some Chaos Theory packages carry another number in the version field (442, 382, 483…) while their
 * header is the v100 one, recognised by the 0x0FF0ADDE tag after the table offsets.
 */
export function pkgVersion(dv: DataView): number {
  const ver = dv.getUint16(4, true);
  if (ver > 140 && dv.byteLength >= 44 && dv.getUint32(40, true) === 0x0ff0adde) return 100;
  return ver;
}

export class UPackage {
  ver = 0; lic = 0; flags = 0;
  /** Splinter Cell: Conviction (Ubisoft LEAD engine, v100 licensee 89–90): packages from .umd containers. */
  lead = false;
  names: string[] = [];
  imports: UImport[] = [];
  exports: UExport[] = [];
  /** Chaos Theory Versus: the hash written after each name reference, as seen in the tables (to check property lists). */
  readonly nameHash = new Map<number, number>();
  private constructor(public readonly fileName: string, private readonly readRange: RangeReader) {}

  /** The whole package in memory (decrypted). */
  static fromBytes(data: Uint8Array, fileName = ''): UPackage {
    const p = new UPackage(fileName, async (o, e) => data.subarray(o, e));
    // LEAD packages (licensee 80–95, Conviction presets 81) also carry the extra i32
    if (data.length >= 64) { const dv = new DataView(data.buffer, data.byteOffset, 64), x = scxHeader(pkgVersion(dv), dv.getUint16(6, true)) || leadHeader(pkgVersion(dv), dv.getUint16(6, true)) ? 4 : 0, no = dv.getInt32(16 + x, true); if (no > 0 && no < data.length) p.lead = isLeadPackage(pkgVersion(dv), dv.getUint16(6, true), data.subarray(no, no + 256)); }
    p.parseTables(data, 0, data, 0, data.length);
    return p;
  }

  /** Package by ranges: only the header, the name table and the import/export tables are read (usually at the end of the file). */
  static async open(read: RangeReader, size: number, fileName = '', opts: { lead?: boolean } = {}): Promise<UPackage> {
    const p = new UPackage(fileName, read);
    p.lead = !!opts.lead;
    const h = await read(0, Math.min(size, 64));
    const dv = new DataView(h.buffer, h.byteOffset, h.byteLength);
    if (h.length < 36 || dv.getUint32(0, true) !== UE_PKG_MAGIC) throw new Error(`${fileName || 'Файл'}: не пакет Unreal (нет сигнатуры 0x9E2A83C1)`);
    const ver = pkgVersion(dv), lic = dv.getUint16(6, true), x = scxHeader(ver, lic) || p.lead ? 4 : 0;
    const no = dv.getInt32(16 + x, true), eo = dv.getInt32(24 + x, true), io = dv.getInt32(32 + x, true), nn = dv.getInt32(12 + x, true);
    if (no < 0 || no > size || eo < 0 || eo > size || io < 0 || io > size) throw new Error(`${fileName}: повреждённый заголовок пакета`);
    // names: by an estimated length, reading more if needed
    let nEnd = Math.min(size, no + Math.max(4096, nn * 48));
    let names = await read(no, nEnd);
    if (!p.lead) p.lead = isLeadPackage(ver, lic, names);
    for (let k = 0; k < 6; k++) {
      try { p.names = []; const r = new UReader(names); for (let i = 0; i < nn; i++) p.names.push(p.lead ? r.leadName(leadNamePrefix(ver, lic)) : r.name(ver, lic, no)); break; }
      catch (e) { if (nEnd >= size) throw e; nEnd = Math.min(size, no + (nEnd - no) * 4); names = await read(no, nEnd); }
    }
    const t0 = Math.min(io, eo), tail = await read(t0, size);
    p.parseTables(h, -1, tail, t0, size);
    return p;
  }

  private parseTables(head: Uint8Array, namesOff: number, tail: Uint8Array, tailOff: number, size: number): void {
    const r = new UReader(head);
    r.u32();
    r.u16(); this.ver = pkgVersion(r.dv); this.lic = r.u16();
    if (scxHeader(this.ver, this.lic) || this.lead) r.u32();
    this.flags = r.u32();
    if (this.ver < 60 || (this.ver > 140 && !hashedNames(this.ver))) throw new Error(`${this.fileName}: версия пакета ${this.ver} — поддерживаются Unreal Engine 1–2 (60–140)`);
    const nn = r.i32(), no = r.i32(), en = r.i32(), eo = r.i32(), inn = r.i32(), io = r.i32();
    if ([nn, en, inn].some((n) => n < 0 || n > 4_000_000) || [no, eo, io].some((o) => o < 0 || o > size)) throw new Error(`${this.fileName}: повреждённый заголовок пакета`);
    if (namesOff >= 0) { r.pos = no; this.names = []; for (let i = 0; i < nn; i++) this.names.push(this.lead ? r.leadName(leadNamePrefix(this.ver, this.lic)) : r.name(this.ver, this.lic)); }
    const t = new UReader(tail);
    t.pos = io - tailOff;
    // Chaos Theory Versus (v175): every name reference in the tables carries a compact hash of the name after it
    // Splinter Cell: Conviction (LEAD): names in the tables are u32 (index | number << 16), imports are four u32
    const lname = (): string => { const v = t.u32(), b = this.names[v & 0xffff] ?? '', n = v >>> 16; return n ? `${b}_${n & 7 ? n : n >> 3}` : b; };
    const nm = this.lead ? lname : hashedNames(this.ver) ? () => { const i = t.idx(); this.nameHash.set(i, t.idx()); return this.names[i] ?? ''; } : () => this.names[t.idx()] ?? '';
    for (let i = 0; i < inn; i++) this.imports.push({ classPackage: nm(), className: nm(), outer: t.i32(), name: nm() });
    t.pos = eo - tailOff;
    for (let i = 0; i < en; i++) {
      const classIndex = t.idx(), superIndex = t.idx(), outer = t.i32(), name = nm(), flags = t.u32();
      if (this.lead && this.ver === 102) t.u32(); // Blacklist: one more u32 (0) after the flags
      const sz = t.idx(), offset = sz > 0 ? t.idx() : 0;
      this.exports.push({ classIndex, superIndex, outer, name, flags, size: sz, offset, className: '' });
    }
    for (const e of this.exports) e.className = e.classIndex === 0 ? 'Class' : this.objName(e.classIndex);
  }

  /** Object name by reference (>0 = export, <0 = import). */
  objName(ref: number): string { return ref > 0 ? this.exports[ref - 1]?.name ?? '' : ref < 0 ? this.imports[-ref - 1]?.name ?? '' : ''; }
  /** Object path by reference: Package.Group.Name (for exports, without the own package name). */
  objPath(ref: number): string {
    const parts: string[] = [];
    for (let k = 0; ref && k < 16; k++) {
      if (ref > 0) { const e = this.exports[ref - 1]; if (!e) break; parts.unshift(e.name); ref = e.outer; }
      else { const im = this.imports[-ref - 1]; if (!im) break; parts.unshift(im.name); ref = im.outer; }
    }
    return parts.join('.');
  }
  /** Object class by reference. */
  objClass(ref: number): string { return ref > 0 ? this.exports[ref - 1]?.className ?? '' : ref < 0 ? this.imports[-ref - 1]?.className ?? '' : ''; }
  /** Only the start of an object (up to n bytes), for quick checks. */
  async readerHead(e: UExport, n: number): Promise<UReader> { const r = new UReader(e.size > 0 ? await this.readRange(e.offset, e.offset + Math.min(e.size, n)) : new Uint8Array(0), this.ver, this.lic); r.base = e.offset; return r; }
  async reader(e: UExport): Promise<UReader> { const r = new UReader(e.size > 0 ? await this.readRange(e.offset, e.offset + e.size) : new Uint8Array(0), this.ver, this.lic); r.base = e.offset; return r; }
  name(i: number): string { return this.names[i] ?? `name#${i}`; }
  /** Lineage II package (version 123, licensee 16–36): its own fields in materials and animations. */
  /** Unreal II: The Awakening (ver 110, Legend licensee versions). */
  get u2(): boolean { return this.ver === 110 && this.lic >= 1000; }
  get l2(): boolean { return this.ver === 123 && this.lic >= 16 && this.lic < 37; }
  /** Splinter Cell (ver 100, licensee 9–17): its own StaticMesh and SkeletalMesh layouts. */
  get sc(): boolean { return this.ver === 100 && this.lic >= 9 && this.lic <= 17; }
  /** Splinter Cell: Chaos Theory (ver 100, licensee ≥ 83): packed StaticMesh vertices, strip sections. */
  get sct(): boolean { return !this.lead && this.ver === 100 && this.lic >= 83; }
  /** Splinter Cell: Double Agent single player (ver 100, licensee 125–200; packages rebuilt from the .ulnc/.tlnc/.lin streams). */
  get scda(): boolean { return !this.lead && this.ver === 100 && this.lic >= 125 && this.lic <= 200; }
  /** Chaos Theory Versus / Double Agent multiplayer (v174–275): names with hashes, tagged structs, UT2004-like meshes. */
  get vs(): boolean { return hashedNames(this.ver); }
}

export type UPropValue = number | boolean | string | number[] | { struct: string; data: Uint8Array; props?: Map<string, UProp> } | { array: Uint8Array };
export interface UProp { name: string; type: number; index: number; value: UPropValue }

const PT = { BYTE: 1, INT: 2, BOOL: 3, FLOAT: 4, OBJECT: 5, NAME: 6, STRING: 7, CLASS: 8, ARRAY: 9, STRUCT: 10, VECTOR: 11, ROTATOR: 12, STR: 13, MAP: 14, FIXED: 15 } as const;

/** Object properties (tagged UE2) up to "None". Objects as package references, names as strings. */
export function readProps(pkg: UPackage, r: UReader): Map<string, UProp> {
  if (hashedNames(pkg.ver)) return readProps175(pkg, r);
  if (pkg.lead) return readPropsLead(pkg, r);
  const out = new Map<string, UProp>();
  const nref = (x: UReader) => x.idx();
  for (let guard = 0; guard < 4096; guard++) {
    const name = pkg.name(nref(r));
    if (name === 'None') break;
    const info = r.u8v(), type = info & 15, sz = (info >> 4) & 7, isArr = !!(info & 0x80);
    const struct = type === PT.STRUCT ? pkg.name(nref(r)) : '';
    let size: number;
    switch (sz) { case 0: size = 1; break; case 1: size = 2; break; case 2: size = 4; break; case 3: size = 12; break; case 4: size = 16; break; case 5: size = r.u8v(); break; case 6: size = r.u16(); break; default: size = r.i32(); }
    let index = 0;
    if (isArr && type !== PT.BOOL) {
      const b = r.u8v();
      index = b < 128 ? b : b < 192 ? ((b & 0x7f) << 8) | r.u8v() : ((b & 0x3f) << 24) | (r.u8v() << 16) | (r.u8v() << 8) | r.u8v();
    }
    const end = r.pos + (type === PT.BOOL ? 0 : size);
    let value: UPropValue;
    const sub = new UReader(r.u8.subarray(r.pos, end), r.ver, r.lic);
    switch (type) {
      case PT.BOOL: value = isArr; break;
      case PT.BYTE: value = size >= 1 ? sub.u8v() : 0; break;
      case PT.INT: value = size >= 4 ? sub.i32() : 0; break;
      case PT.FLOAT: value = size >= 4 ? sub.f32() : 0; break;
      case PT.OBJECT: case PT.CLASS: value = size ? sub.idx() : 0; break;
      case PT.NAME: value = size ? pkg.name(nref(sub)) : ''; break;
      case PT.STR: case PT.STRING: value = size ? sub.str() : ''; break;
      case PT.VECTOR: value = size >= 12 ? sub.vec() : [0, 0, 0]; break;
      case PT.ROTATOR: value = size >= 12 ? [sub.i32(), sub.i32(), sub.i32()] : [0, 0, 0]; break;
      case PT.STRUCT: value = { struct, data: sub.u8 }; break;
      default: value = { array: sub.u8 };
    }
    if (type !== PT.BOOL) r.pos = end;
    out.set(index ? `${name}[${index}]` : name, { name, type, index, value });
  }
  return out;
}

/**
 * Conviction (LEAD) properties: UE2 tags with u32 names (index | number << 16). Some tags have no value although they give
 * a size (Group, CatalogActorName, CatalogItem — stripped at cooking), so the list is walked with backtracking: a value as
 * the tag says, else none, whichever lets the list run to its None.
 */
function readPropsLead(pkg: UPackage, r: UReader): Map<string, UProp> {
  const u8 = r.u8, dv = r.dv, nn = pkg.names.length;
  interface Tag { at: number; name: string; type: number; struct: string; isArr: boolean; index: number; v: number; size: number; stripped?: boolean }
  let budget = 20000;
  const walk = (p: number, out: Tag[]): number => {
    for (;;) {
      if (--budget < 0 || p + 4 > u8.length) return -1;
      const ni = dv.getUint16(p, true);
      if (ni >= nn) return -1;
      const name = pkg.names[ni]!;
      if (name === 'None') return p + 4;
      if (p + 5 > u8.length) return -1;
      const info = u8[p + 4]!, type = info & 15, sz = (info >> 4) & 7, isArr = !!(info & 0x80);
      if (!type || type > 13) return -1;
      let q = p + 5, struct = '';
      if (type === PT.STRUCT) { if (q + 4 > u8.length) return -1; const si = dv.getUint16(q, true); if (si >= nn) return -1; struct = pkg.names[si]!; q += 4; }
      let size: number;
      if (sz < 5) size = [1, 2, 4, 12, 16][sz]!;
      else if (sz === 5) { if (q >= u8.length) return -1; size = u8[q++]!; }
      else if (sz === 6) { if (q + 2 > u8.length) return -1; size = dv.getUint16(q, true); q += 2; }
      else { if (q + 4 > u8.length) return -1; size = dv.getInt32(q, true); q += 4; }
      let index = 0;
      if (isArr && type !== PT.BOOL) {
        if (q >= u8.length) return -1;
        const b = u8[q++]!;
        if (b < 128) index = b; else if (b < 192) { index = ((b & 0x7f) << 8) | u8[q++]!; } else { index = ((b & 0x3f) << 24) | (u8[q]! << 16) | (u8[q + 1]! << 8) | u8[q + 2]!; q += 3; }
      }
      if (type === PT.BOOL) size = 0;
      const tag: Tag = { at: q, name, type, struct, isArr, index, v: q, size };
      if (size > 0) {
        // the value as the tag says, else none (stripped catalog / editor values keep their tag)
        const mark = out.length;
        if (q + size <= u8.length) {
          out.push(tag);
          const end = walk(q + size, out);
          if (end >= 0) return end;
          out.length = mark;
        }
        out.push({ ...tag, size: 0, stripped: true });
        p = q;
        continue;
      }
      out.push(tag);
      p = q;
    }
  };
  const tags: Tag[] = [], end = walk(r.pos, tags);
  if (end < 0) throw new Error(`LEAD: не разобран список свойств @${r.pos}`);
  r.pos = end;
  const out = new Map<string, UProp>();
  for (const t of tags) {
    if (t.stripped) continue;
    const sub = new UReader(u8.subarray(t.v, t.v + t.size), r.ver, r.lic);
    let value: UPropValue;
    switch (t.type) {
      case PT.BOOL: value = t.isArr; break;
      case PT.BYTE: value = t.size >= 1 ? sub.u8v() : 0; break;
      case PT.INT: value = t.size >= 4 ? sub.i32() : 0; break;
      case PT.FLOAT: value = t.size >= 4 ? sub.f32() : 0; break;
      case PT.OBJECT: case PT.CLASS: try { value = t.size ? sub.idx() : 0; } catch { value = 0; } break;
      case PT.NAME: value = t.size >= 4 ? pkg.name(sub.u32() & 0xffff) : 'None'; break;
      case PT.STR: case PT.STRING: try { value = t.size ? sub.str() : ''; } catch { value = ''; } break;
      case PT.VECTOR: value = t.size >= 12 ? sub.vec() : [0, 0, 0]; break;
      case PT.ROTATOR: value = t.size >= 12 ? [sub.i32(), sub.i32(), sub.i32()] : [0, 0, 0]; break;
      case PT.STRUCT: value = { struct: t.struct, data: sub.u8 }; break;
      default: value = { array: sub.u8 };
    }
    out.set(t.index ? `${t.name}[${t.index}]` : t.name, { name: t.name, type: t.type, index: t.index, value });
  }
  return out;
}

/**
 * Chaos Theory Versus (v175) properties: every name (property names, struct names, name values) is followed by a
 * compact hash that the stored sizes do not count, and structs are tagged lists too (Vector = X, Y, Z, None). So the
 * lists are parsed rather than skipped by size; Vector / Rotator / Color / Plane structs are packed back into the binary
 * form the readers expect; arrays keep their bytes (with the hashes) up to the real end found by parsing their elements.
 */
function readProps175(pkg: UPackage, r: UReader, depth = 0): Map<string, UProp> {
  const out = new Map<string, UProp>();
  const fname = (x: UReader): string => {
    const i = x.idx(), h = x.idx(), known = i === 0 ? 0 : pkg.nameHash.get(i); // None is always written with 0
    if (i < 0 || i >= pkg.names.length || (known !== undefined && known !== h)) throw new Error(`v175: неверное имя ${i}/${h} @${x.pos}`);
    return pkg.names[i]!;
  };
  for (let guard = 0; guard < 4096; guard++) {
    const name = fname(r);
    if (name === 'None') break;
    const info = r.u8v(), type = info & 15, sz = (info >> 4) & 7, isArr = !!(info & 0x80);
    const struct = type === PT.STRUCT ? fname(r) : '';
    let size: number;
    switch (sz) { case 0: size = 1; break; case 1: size = 2; break; case 2: size = 4; break; case 3: size = 12; break; case 4: size = 16; break; case 5: size = r.u8v(); break; case 6: size = r.u16(); break; default: size = r.i32(); }
    let index = 0;
    if (isArr && type !== PT.BOOL) {
      const b = r.u8v();
      index = b < 128 ? b : b < 192 ? ((b & 0x7f) << 8) | r.u8v() : ((b & 0x3f) << 24) | (r.u8v() << 16) | (r.u8v() << 8) | r.u8v();
    }
    const start = r.pos;
    let value: UPropValue;
    switch (type) {
      case PT.BOOL: value = isArr; break;
      case PT.NAME: value = fname(r); break;
      // object references are compact indices whose stored size can be short (the tables were renumbered)
      case PT.OBJECT: case PT.CLASS: value = size ? r.idx() : 0; break;
      case PT.STRUCT: {
        // a fixed size code (Vector 12, Color 4…) means a binary struct; otherwise a tagged list (even Plane, PointRegion)
        let sub: Map<string, UProp> | null = null;
        if (sz >= 5 && depth < 8) {
          try { sub = readProps175(pkg, r, depth + 1); } catch { sub = null; r.pos = start; }
        }
        if (sub) value = { struct, data: packStruct(struct, sub), props: sub } as UPropValue;
        else { r.need(size); value = { struct, data: r.u8.subarray(start, start + size) }; r.pos = start + size; }
        break;
      }
      case PT.ARRAY: {
        // the element type is not in the tag: tagged structs, plain values of the stored size, or names (each with a
        // hash the size does not count); the reading after which the next property name is valid wins
        const sizeEnd = start + size;
        const tryEnd = (fn: (t: UReader) => void): number => {
          try { const t = new UReader(r.u8, r.ver, r.lic); t.base = r.base; t.pos = start; fn(t); return t.pos; } catch { return -1; }
        };
        const nextOk = (o: number): boolean => {
          if (o < 0 || o > r.u8.length) return false;
          if (o === r.u8.length) return depth === 0;
          try { const t = new UReader(r.u8, r.ver, r.lic); t.pos = o; fname(t); return true; } catch { return false; }
        };
        const count = (t: UReader) => { const n = t.idx(); if (n < 0 || n > 100000) throw new Error('n'); return n; };
        const cands = [
          tryEnd((t) => { const n = count(t); if (!n) throw new Error('empty'); for (let k = 0; k < n; k++) readProps175(pkg, t, depth + 1); }),
          sizeEnd,
          tryEnd((t) => { const n = count(t); for (let k = 0; k < n; k++) fname(t); }),
        ];
        const end = cands.find((c) => c >= sizeEnd && nextOk(c)) ?? sizeEnd;
        r.need(end - start);
        value = { array: r.u8.subarray(start, end) };
        r.pos = end;
        break;
      }
      default: {
        const sub = new UReader(r.u8.subarray(start, start + size), r.ver, r.lic); sub.base = r.base + start;
        switch (type) {
          case PT.BYTE: value = size >= 1 ? sub.u8v() : 0; break;
          case PT.INT: value = size >= 4 ? sub.i32() : 0; break;
          case PT.FLOAT: value = size >= 4 ? sub.f32() : 0; break;
          case PT.OBJECT: case PT.CLASS: value = size ? sub.idx() : 0; break;
          case PT.STR: case PT.STRING: value = size ? sub.str() : ''; break;
          case PT.VECTOR: value = size >= 12 ? sub.vec() : [0, 0, 0]; break;
          case PT.ROTATOR: value = size >= 12 ? [sub.i32(), sub.i32(), sub.i32()] : [0, 0, 0]; break;
          default: value = { array: sub.u8 };
        }
        r.need(size); r.pos = start + size;
      }
    }
    out.set(index ? `${name}[${index}]` : name, { name, type, index, value });
    // Double Agent multiplayer groups actor properties in MS_* structs (msPosition: Location, Rotation; msVisual:
    // DrawType, StaticMesh; msDisplay: DrawScale…): their members are lifted to the object's own list
    if (depth === 0 && /^MS_/.test(struct) && typeof value === 'object' && 'props' in value && value.props)
      for (const [k, v] of value.props) if (!out.has(k)) out.set(k, v);
  }
  return out;
}

/** A tagged struct of v175 packed into its binary form (Vector, Rotator, Color, Plane, Scale…), as far as known. */
function packStruct(struct: string, p: Map<string, UProp>): Uint8Array {
  const f = (k: string) => { const v = p.get(k)?.value; return typeof v === 'number' ? v : 0; };
  const fields: Record<string, Array<[string, 'f' | 'i' | 'b']>> = {
    Vector: [['X', 'f'], ['Y', 'f'], ['Z', 'f']], Rotator: [['Pitch', 'i'], ['Yaw', 'i'], ['Roll', 'i']],
    Plane: [['X', 'f'], ['Y', 'f'], ['Z', 'f'], ['W', 'f']], Color: [['B', 'b'], ['G', 'b'], ['R', 'b'], ['A', 'b']],
    Range: [['Min', 'f'], ['Max', 'f']], IntPoint: [['X', 'i'], ['Y', 'i']],
  };
  const list = fields[struct];
  if (!list) return new Uint8Array(0);
  const out = new Uint8Array(list.reduce((n, [, t]) => n + (t === 'b' ? 1 : 4), 0)), dv = new DataView(out.buffer);
  let o = 0;
  for (const [k, t] of list) { if (t === 'f') dv.setFloat32(o, f(k), true); else if (t === 'i') dv.setInt32(o, f(k), true); else dv.setUint8(o, f(k)); o += t === 'b' ? 1 : 4; }
  return out;
}

/** The state frame before properties of objects with RF_HasStack (map actors): Node, StateNode, ProbeMask (u64), LatentAction, [Offset]. */
export function skipStateFrame(e: UExport, r: UReader): void {
  if (!(e.flags & 0x02000000)) return;
  const node = r.idx(); r.idx(); r.u32(); r.u32(); r.i32();
  if (node) r.idx();
}

export const propNum = (p: Map<string, UProp>, k: string, def = 0): number => { const v = p.get(k)?.value; return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : def; };
export const propObj = (p: Map<string, UProp>, k: string): number => { const v = p.get(k)?.value; return typeof v === 'number' ? v : 0; };
