// Inno Setup headers: the setup loader table in the .exe, the versioned setup header and its entry lists, the data entries.
// Written after the format as documented by innoextract (zlib licence, © Daniel Scharrer); the code here is our own.
// Only what is needed to list and extract files is kept; other entries are parsed to be skipped exactly. Each field depends
// on the Inno Setup version that wrote the installer (1.3 … 6.4), as in innoextract.

export const V = (a: number, b: number, c: number, d = 0): number => a * 2 ** 24 + b * 2 ** 16 + c * 2 ** 8 + d;

export interface InnoVersion { v: number; unicode: boolean; isx: boolean; known: boolean; text: string }

/** Known version strings (64 bytes at the start of setup-0), in ascending order. */
const KNOWN: [string, number, number][] = (() => {
  const U = 1, X = 2, list: [string, number, number][] = [];
  const add = (s: string, v: number, f = 0) => list.push([s, v, f]);
  add('Inno Setup Setup Data (1.3.3)', V(1, 3, 3)); add('Inno Setup Setup Data (1.3.9)', V(1, 3, 9)); add('Inno Setup Setup Data (1.3.10)', V(1, 3, 10));
  add('Inno Setup Setup Data (1.3.10) with ISX (1.3.10)', V(1, 3, 10), X); add('Inno Setup Setup Data (1.3.12) with ISX (1.3.12.1)', V(1, 3, 12, 1), X);
  add('Inno Setup Setup Data (1.3.21)', V(1, 3, 21)); add('Inno Setup Setup Data (1.3.21) with ISX (1.3.17)', V(1, 3, 21), X);
  add('Inno Setup Setup Data (1.3.24)', V(1, 3, 24)); add('Inno Setup Setup Data (1.3.21) with ISX (1.3.24)', V(1, 3, 24), X);
  add('Inno Setup Setup Data (1.3.25)', V(1, 3, 25)); add('Inno Setup Setup Data (1.3.25) with ISX (1.3.25)', V(1, 3, 25), X);
  add('Inno Setup Setup Data (2.0.0)', V(2, 0, 0)); add('Inno Setup Setup Data (2.0.1)', V(2, 0, 1)); add('Inno Setup Setup Data (2.0.2)', V(2, 0, 2));
  add('Inno Setup Setup Data (2.0.5)', V(2, 0, 5)); add('Inno Setup Setup Data (2.0.6a)', V(2, 0, 6)); add('Inno Setup Setup Data (2.0.6a) with ISX (2.0.3)', V(2, 0, 6), X);
  add('Inno Setup Setup Data (2.0.7)', V(2, 0, 7)); add('Inno Setup Setup Data (2.0.8)', V(2, 0, 8)); add('Inno Setup Setup Data (2.0.8) with ISX (2.0.3)', V(2, 0, 8), X);
  add('Inno Setup Setup Data (2.0.8) with ISX (2.0.10)', V(2, 0, 10), X); add('Inno Setup Setup Data (2.0.11)', V(2, 0, 11));
  add('Inno Setup Setup Data (2.0.11) with ISX (2.0.11)', V(2, 0, 11), X); add('Inno Setup Setup Data (2.0.17)', V(2, 0, 17));
  add('Inno Setup Setup Data (2.0.17) with ISX (2.0.11)', V(2, 0, 17), X); add('Inno Setup Setup Data (2.0.18)', V(2, 0, 18));
  add('Inno Setup Setup Data (2.0.18) with ISX (2.0.11)', V(2, 0, 18), X); add('Inno Setup Setup Data (3.0.0a)', V(3, 0, 0));
  add('Inno Setup Setup Data (3.0.1)', V(3, 0, 1)); add('Inno Setup Setup Data (3.0.1) with ISX (3.0.0)', V(3, 0, 1), X);
  add('Inno Setup Setup Data (3.0.3)', V(3, 0, 3)); add('Inno Setup Setup Data (3.0.3) with ISX (3.0.3)', V(3, 0, 3), X);
  add('Inno Setup Setup Data (3.0.4)', V(3, 0, 4)); add('My Inno Setup Extensions Setup Data (3.0.4)', V(3, 0, 4), X);
  add('Inno Setup Setup Data (3.0.5)', V(3, 0, 5)); add('My Inno Setup Extensions Setup Data (3.0.6.1)', V(3, 0, 6, 1), X);
  for (const s of ['4.0.0a', '4.0.1', '4.0.3', '4.0.5', '4.0.9', '4.0.10', '4.0.11', '4.1.0', '4.1.2', '4.1.3', '4.1.4', '4.1.5', '4.1.6', '4.1.8',
    '4.2.0', '4.2.1', '4.2.2', '4.2.3', '4.2.4', '4.2.5', '4.2.6', '5.0.0', '5.0.1', '5.0.3', '5.0.4', '5.1.0', '5.1.2', '5.1.7', '5.1.10', '5.1.13',
    '5.2.0', '5.2.1', '5.2.3', '5.2.5']) {
    const [a, b, c] = s.replace('a', '').split('.').map(Number) as [number, number, number];
    add(`Inno Setup Setup Data (${s})`, V(a, b, c));
  }
  add('Inno Setup Setup Data (5.2.5) (u)', V(5, 2, 5), U);
  for (const s of ['5.3.0', '5.3.3', '5.3.5', '5.3.6', '5.3.7', '5.3.8', '5.3.9', '5.3.10']) {
    const [a, b, c] = s.split('.').map(Number) as [number, number, number];
    add(`Inno Setup Setup Data (${s})`, V(a, b, c)); add(`Inno Setup Setup Data (${s}) (u)`, V(a, b, c), U);
  }
  add('', V(5, 3, 10, 1)); add('', V(5, 3, 10, 1), U);
  add('Inno Setup Setup Data (5.4.2)', V(5, 4, 2)); add('Inno Setup Setup Data (5.4.2) (u)', V(5, 4, 2), U);
  add('', V(5, 4, 2, 1)); add('', V(5, 4, 2, 1), U);
  add('Inno Setup Setup Data (5.5.0)', V(5, 5, 0)); add('Inno Setup Setup Data (5.5.0) (u)', V(5, 5, 0), U);
  add('', V(5, 5, 0, 1)); add('', V(5, 5, 0, 1), U);
  add('Inno Setup Setup Data (5.5.6)', V(5, 5, 6)); add('Inno Setup Setup Data (5.5.6) (u)', V(5, 5, 6), U);
  add('Inno Setup Setup Data (5.5.7)', V(5, 5, 7)); add('Inno Setup Setup Data (5.5.7) (u)', V(5, 5, 7), U);
  add('Inno Setup Setup Data (5.5.7) (U)', V(5, 5, 7), U); add('Inno Setup Setup Data (5.5.8) (u)', V(5, 5, 7), U);
  add('', V(5, 5, 7, 1)); add('', V(5, 5, 7, 1), U);
  add('Inno Setup Setup Data (5.6.0)', V(5, 6, 0)); add('Inno Setup Setup Data (5.6.0) (u)', V(5, 6, 0), U);
  add('Inno Setup Setup Data (5.6.2)', V(5, 6, 2)); add('Inno Setup Setup Data (5.6.2) (u)', V(5, 6, 2), U);
  add('Inno Setup Setup Data (6.0.0) (u)', V(6, 0, 0), U); add('Inno Setup Setup Data (6.1.0) (u)', V(6, 1, 0), U);
  add('Inno Setup Setup Data (6.3.0)', V(6, 3, 0), U); add('Inno Setup Setup Data (6.4.0)', V(6, 4, 0), U);
  add('Inno Setup Setup Data (6.4.0.1)', V(6, 4, 0, 1), U);
  return list;
})();

export function parseInnoVersion(raw: Uint8Array): InnoVersion {
  let end = raw.indexOf(0);
  if (end < 0) end = raw.length;
  const text = String.fromCharCode(...raw.subarray(0, end));
  const k = KNOWN.find(([s]) => s && s === text);
  if (k) return { v: k[1], unicode: (k[2] & 1) !== 0, isx: (k[2] & 2) !== 0, known: true, text };
  if (!text.includes('Inno Setup')) throw new Error('Inno Setup: неизвестная версия данных');
  let v = 0;
  for (const m of text.matchAll(/\((\d+)\.(\d+)\.(\d+)a?(?:\.(\d+))?/g)) v = Math.max(v, V(+m[1]!, +m[2]!, +m[3]!, +(m[4] ?? 0)));
  if (!v) throw new Error('Inno Setup: неизвестная версия данных');
  return { v, unicode: v >= V(6, 3, 0) || /\((u|U)\)/.test(text), isx: /My Inno Setup Extensions|with ISX/.test(text), known: false, text };
}

/** Versions whose data string is shared by several layouts: the next layout to try, or 0. */
export function nextInnoVersion(ver: InnoVersion): number {
  const flags = (ver.unicode ? 1 : 0) | (ver.isx ? 2 : 0);
  const r = KNOWN.find(([, v, f]) => v > ver.v && f === flags);
  return r ? r[1] : 0;
}
export function isAmbiguous(v: number): boolean {
  return [V(1, 3, 21), V(2, 0, 1), V(3, 0, 3), V(4, 2, 3), V(5, 3, 10), V(5, 4, 2), V(5, 5, 0), V(5, 5, 7), V(5, 5, 7, 1)].includes(v);
}

/** Little-endian reader over a decompressed header block. Reading past the end throws. */
class R {
  p = 0;
  constructor(readonly u: Uint8Array) {}
  private need(n: number): void { if (this.p + n > this.u.length) throw new Error('Inno Setup: заголовок обрывается'); }
  u8(): number { this.need(1); return this.u[this.p++]!; }
  u16(): number { this.need(2); const v = this.u[this.p]! | (this.u[this.p + 1]! << 8); this.p += 2; return v; }
  u32(): number { this.need(4); const u = this.u, p = this.p; this.p += 4; return (u[p]! | (u[p + 1]! << 8) | (u[p + 2]! << 16) | (u[p + 3]! << 24)) >>> 0; }
  u64(): number { const lo = this.u32(), hi = this.u32(); return hi * 2 ** 32 + lo; }
  skip(n: number): void { this.need(n); this.p += n; }
  str(): Uint8Array { const n = this.u32(); this.need(n); const s = this.u.subarray(this.p, this.p + n); this.p += n; return s; }
  /** A Delphi set of `n` flags: ceil(n/8) bytes, 3 bytes are padded to 4. */
  flags(n: number): number {
    const bytes = Math.ceil(n / 8);
    let v = 0;
    for (let i = 0; i < bytes; i++) { const b = this.u8(); if (i < 4) v += b * 2 ** (8 * i); }
    if (bytes === 3) this.u8();
    return v;
  }
  get end(): boolean { return this.p >= this.u.length; }
}

const ge = (ver: InnoVersion, a: number, b: number, c: number, d = 0) => ver.v >= V(a, b, c, d);
const lt = (ver: InnoVersion, a: number, b: number, c: number, d = 0) => ver.v < V(a, b, c, d);

/** Count flags added under version conditions: [condition, …] → the number of true ones. */
const count = (...conds: boolean[]) => conds.filter(Boolean).length;

function winver(r: R, ver: InnoVersion): void {
  const data = (ge(ver, 1, 3, 19) ? 2 : 0) + 2;
  r.skip(2 * (2 * data + (ge(ver, 1, 3, 19) ? 2 : 0)));
}

export interface InnoHeader {
  baseFilename: string;
  counts: { language: number; message: number; permission: number; type: number; component: number; task: number; directory: number; file: number;
    data: number; icon: number; ini: number; registry: number; delete: number; uninstallDelete: number; run: number; uninstallRun: number };
  compression: 'stored' | 'zlib' | 'bzip2' | 'lzma1' | 'lzma2' | 'zstd' | 'unknown';
  slicesPerDisk: number;
  encryption: boolean;
}

function decodeStr(s: Uint8Array, ver: InnoVersion, codepage = 1252): string {
  if (ver.unicode) return new TextDecoder('utf-16le').decode(s);
  try { return new TextDecoder(`windows-${codepage}`).decode(s); } catch { return new TextDecoder('windows-1252').decode(s); }
}

function readHeader(r: R, ver: InnoVersion): InnoHeader & { baseRaw: Uint8Array } {
  const isx = ver.isx;
  if (lt(ver, 1, 3, 0)) r.u32();
  r.str(); r.str(); // app name, versioned name
  if (ge(ver, 1, 3, 0)) r.str(); // app id
  r.str(); // copyright
  if (ge(ver, 1, 3, 0)) { r.str(); r.str(); } // publisher, publisher url
  if (ge(ver, 5, 1, 13)) r.str(); // support phone
  if (ge(ver, 1, 3, 0)) { r.str(); r.str(); r.str(); } // support url, updates url, version
  r.str(); r.str(); // default dir, default group
  if (lt(ver, 3, 0, 0)) r.str(); // uninstall icon name
  const baseRaw = r.str();
  if (ge(ver, 1, 3, 0) && lt(ver, 5, 2, 5)) { r.str(); r.str(); r.str(); } // license, info before, info after
  if (ge(ver, 1, 3, 3)) r.str(); // uninstall files dir
  if (ge(ver, 1, 3, 6)) { r.str(); r.str(); } // uninstall name, icon
  if (ge(ver, 1, 3, 14)) r.str(); // app mutex
  if (ge(ver, 3, 0, 0)) { r.str(); r.str(); } // default user name, organisation
  if (ge(ver, 4, 0, 0) || (isx && ge(ver, 3, 0, 6, 1))) r.str(); // default serial
  if ((ge(ver, 4, 0, 0) && lt(ver, 5, 2, 5)) || (isx && ge(ver, 1, 3, 24))) r.str(); // compiled code
  if (ge(ver, 4, 2, 4)) { r.str(); r.str(); r.str(); r.str(); } // readme, contact, comments, modify path
  if (ge(ver, 5, 3, 8)) r.str(); // create uninstall registry key
  if (ge(ver, 5, 3, 10)) r.str(); // uninstallable
  if (ge(ver, 5, 5, 0)) r.str(); // close applications filter
  if (ge(ver, 5, 5, 6)) r.str(); // setup mutex
  if (ge(ver, 5, 6, 1)) { r.str(); r.str(); } // changes environment, associations
  if (ge(ver, 6, 3, 0)) { r.str(); r.str(); } // architectures expressions
  if (ge(ver, 5, 2, 5)) { r.str(); r.str(); r.str(); } // license, info before, info after
  if (ge(ver, 5, 2, 1) && lt(ver, 5, 3, 10)) r.str(); // uninstaller signature
  if (ge(ver, 5, 2, 5)) r.str(); // compiled code
  if (ge(ver, 2, 0, 6) && !ver.unicode) r.skip(32); // lead bytes
  const c = {
    language: ge(ver, 4, 0, 0) ? r.u32() : ge(ver, 2, 0, 1) ? 1 : 0,
    message: ge(ver, 4, 2, 1) ? r.u32() : 0,
    permission: ge(ver, 4, 1, 0) ? r.u32() : 0,
    type: 0, component: 0, task: 0, directory: 0, file: 0, data: 0, icon: 0, ini: 0, registry: 0, delete: 0, uninstallDelete: 0, run: 0, uninstallRun: 0,
  };
  if (ge(ver, 2, 0, 0) || isx) { c.type = r.u32(); c.component = r.u32(); }
  if (ge(ver, 2, 0, 0) || (isx && ge(ver, 1, 3, 17))) c.task = r.u32();
  c.directory = r.u32(); c.file = r.u32(); c.data = r.u32(); c.icon = r.u32(); c.ini = r.u32(); c.registry = r.u32();
  c.delete = r.u32(); c.uninstallDelete = r.u32(); c.run = r.u32(); c.uninstallRun = r.u32();
  let lic = 0, ib = 0, ia = 0;
  if (lt(ver, 1, 3, 0)) { lic = r.u32() | 0; ib = r.u32() | 0; ia = r.u32() | 0; }
  winver(r, ver);
  if (lt(ver, 6, 4, 0, 1)) r.u32(); // back color
  if (ge(ver, 1, 3, 3) && lt(ver, 6, 4, 0, 1)) r.u32(); // back color 2
  if (lt(ver, 5, 5, 7)) r.u32(); // image back color
  if ((ge(ver, 2, 0, 0) && lt(ver, 5, 0, 4)) || isx) r.u32(); // small image back color
  if (ge(ver, 6, 0, 0)) { r.u8(); r.u32(); r.u32(); } // wizard style, resize percents
  if (ge(ver, 5, 5, 7)) r.u8(); // image alpha format
  if (ge(ver, 6, 4, 0)) r.skip(4);
  else if (ge(ver, 5, 3, 9)) r.skip(20);
  else if (ge(ver, 4, 2, 0)) r.skip(16);
  else r.u32();
  if (ge(ver, 6, 4, 0)) r.skip(44);
  else if (ge(ver, 4, 2, 2)) r.skip(8);
  let slicesPerDisk = 1;
  if (ge(ver, 4, 0, 0)) { r.u64(); slicesPerDisk = r.u32(); } else r.u32();
  if ((ge(ver, 2, 0, 0) && lt(ver, 5, 0, 0)) || (isx && ge(ver, 1, 3, 4))) r.u8(); // install mode
  if (ge(ver, 1, 3, 0)) r.u8(); // uninstall log mode
  if (lt(ver, 5, 0, 0) && (ge(ver, 2, 0, 0) || (isx && ge(ver, 1, 3, 13)))) r.u8(); // uninstall style
  if (ge(ver, 1, 3, 6)) r.u8(); // dir exists warning
  if (isx && ge(ver, 2, 0, 10) && lt(ver, 3, 0, 0)) r.u32();
  if (ge(ver, 3, 0, 0) && lt(ver, 3, 0, 3)) r.u8();
  if (ge(ver, 5, 3, 7)) r.u8();
  else if (ge(ver, 3, 0, 4) || (isx && ge(ver, 3, 0, 3))) r.u8(); // privileges
  if (ge(ver, 5, 7, 0)) r.flags(2); // privileges override
  if (ge(ver, 4, 0, 10)) { r.u8(); r.u8(); } // language dialog, detection
  let compression: InnoHeader['compression'] = 'zlib';
  const cm = (list: InnoHeader['compression'][]) => { const i = r.u8(); compression = list[i] ?? 'unknown'; };
  if (ge(ver, 5, 3, 9)) cm(['stored', 'zlib', 'bzip2', 'lzma1', 'lzma2']);
  else if (ge(ver, 4, 2, 6)) cm(['stored', 'zlib', 'bzip2', 'lzma1']);
  else if (ge(ver, 4, 2, 5)) cm(['stored', 'bzip2', 'lzma1']);
  else if (ge(ver, 4, 1, 5)) cm(['zlib', 'bzip2', 'lzma1']);
  if (ge(ver, 6, 3, 0)) { /* architectures are expressions */ }
  else if (ge(ver, 5, 6, 0)) { r.flags(5); r.flags(5); }
  else if (ge(ver, 5, 1, 0)) { r.flags(4); r.flags(4); }
  if (ge(ver, 5, 2, 1) && lt(ver, 5, 3, 10)) { r.u32(); r.u32(); }
  if (ge(ver, 5, 3, 3)) { r.u8(); r.u8(); } // disable dir page, program group page
  if (ge(ver, 5, 5, 0)) r.u64();
  else if (ge(ver, 5, 3, 6)) r.u32(); // uninstall display size
  if (ver.v === V(5, 3, 10, 1) || ver.v === V(5, 4, 2, 1) || ver.v === V(5, 5, 0, 1)) r.u8();
  // the option flags, in the order innoextract lists them; we need BzipUsed and EncryptionUsed
  const conds: [boolean, string?][] = [
    [true], [lt(ver, 5, 3, 10)], [true], [lt(ver, 5, 3, 3)], [lt(ver, 1, 3, 6)], [lt(ver, 5, 3, 3)], [true],
    [lt(ver, 3, 0, 0) || ge(ver, 3, 0, 3)], [lt(ver, 1, 3, 3)], [true],
    [lt(ver, 6, 4, 0, 1)], [lt(ver, 6, 4, 0, 1)], [lt(ver, 6, 4, 0, 1)], [lt(ver, 6, 4, 0, 1)],
    [true], [lt(ver, 4, 1, 2)], [true], [ge(ver, 1, 2, 6)], [ge(ver, 1, 2, 14)],
    [lt(ver, 3, 0, 4)], [lt(ver, 3, 0, 0)], [lt(ver, 1, 3, 6)], [lt(ver, 5, 6, 1)],
    [ge(ver, 1, 3, 0) && lt(ver, 5, 3, 8)], [ge(ver, 1, 3, 1)], [ge(ver, 1, 3, 3) && lt(ver, 6, 4, 0, 1)], [ge(ver, 1, 3, 10)], [ge(ver, 1, 3, 20)],
    [ge(ver, 2, 0, 0) || (isx && ge(ver, 1, 3, 10))],
    [ge(ver, 2, 0, 0)], [ge(ver, 2, 0, 0)], [ge(ver, 2, 0, 0)], [ge(ver, 2, 0, 0)], [ge(ver, 2, 0, 0)], [ge(ver, 2, 0, 0)],
    [ge(ver, 2, 0, 7)], [ge(ver, 2, 0, 7)],
    [ge(ver, 2, 0, 17) && lt(ver, 4, 1, 5), 'bzip'],
    [ge(ver, 2, 0, 18)], [ge(ver, 3, 0, 0)], [ge(ver, 3, 0, 0)], [ge(ver, 3, 0, 1)], [ge(ver, 3, 0, 3)],
    [ge(ver, 4, 0, 0) || (isx && ge(ver, 3, 0, 3))], [ge(ver, 4, 0, 0) && lt(ver, 4, 0, 10)], [ge(ver, 4, 0, 1) && lt(ver, 4, 0, 10)],
    [ge(ver, 4, 0, 9)], [ge(ver, 4, 1, 3)], [ge(ver, 4, 1, 8)], [ge(ver, 4, 1, 8)],
    [ge(ver, 4, 2, 2), 'encryption'],
    [ge(ver, 5, 0, 4) && lt(ver, 5, 6, 1)], [ge(ver, 5, 1, 7) && !ver.unicode], [ge(ver, 5, 1, 13)], [ge(ver, 5, 2, 1)], [ge(ver, 5, 3, 8)], [ge(ver, 5, 3, 9)],
    [ge(ver, 5, 5, 0)], [ge(ver, 5, 5, 0)], [ge(ver, 5, 5, 0)], [ge(ver, 5, 5, 7)],
    [ge(ver, 6, 0, 0)], [ge(ver, 6, 0, 0)], [ge(ver, 6, 0, 0)], [ge(ver, 6, 3, 0)],
  ];
  const present = conds.filter(([c]) => c);
  const bytes = Math.ceil(present.length / 8), raw: number[] = [];
  for (let i = 0; i < bytes; i++) raw.push(r.u8());
  if (bytes === 3) r.u8();
  const flag = (name: string) => { const i = present.findIndex(([, n]) => n === name); return i >= 0 && ((raw[i >> 3]! >> (i & 7)) & 1) === 1; };
  if (lt(ver, 4, 1, 5)) compression = flag('bzip') ? 'bzip2' : 'zlib';
  if (lt(ver, 1, 3, 0)) r.skip(Math.max(lic, 0) + Math.max(ib, 0) + Math.max(ia, 0));
  return { baseFilename: '', baseRaw, counts: c, compression, slicesPerDisk, encryption: flag('encryption') };
}

function conditionData(r: R, ver: InnoVersion): void {
  const isx = ver.isx;
  if (ge(ver, 2, 0, 0) || (isx && ge(ver, 1, 3, 8))) r.str();
  if (ge(ver, 2, 0, 0) || (isx && ge(ver, 1, 3, 17))) r.str();
  if (ge(ver, 4, 0, 1)) r.str();
  if (ge(ver, 4, 0, 0) || (isx && ge(ver, 1, 3, 24))) r.str();
  if (ge(ver, 4, 1, 0)) { r.str(); r.str(); }
}

function skipLanguage(r: R, ver: InnoVersion): number {
  if (ge(ver, 4, 0, 0)) r.str();
  r.str();
  if (ver.v === V(5, 5, 7, 1)) r.str();
  r.str(); r.str(); r.str(); r.str();
  if (ge(ver, 4, 0, 0)) r.str();
  if (ge(ver, 4, 0, 1)) { r.str(); r.str(); r.str(); }
  const id = r.u32();
  let cp = 1252;
  if (lt(ver, 4, 2, 2)) cp = defaultCodepage(id);
  else if (!ver.unicode) cp = r.u32() || 1252;
  else if (lt(ver, 5, 3, 0)) r.u32();
  r.u32();
  if (lt(ver, 4, 1, 0)) r.u32();
  r.u32(); r.u32(); r.u32();
  if (ver.v === V(5, 5, 7, 1)) r.u32();
  if (ge(ver, 5, 2, 3)) r.u8();
  return cp;
}

function defaultCodepage(lang: number): number {
  switch (lang & 0x3ff) {
    case 0x19: case 0x22: case 0x23: case 0x02: case 0x1a: case 0x2f: return 1251;
    case 0x05: case 0x0e: case 0x15: case 0x18: case 0x1b: case 0x24: return 1250;
    case 0x08: return 1253;
    case 0x1f: return 1254;
    case 0x0d: return 1255;
    case 0x01: return 1256;
    case 0x25: case 0x26: case 0x27: return 1257;
    case 0x11: return 932;
    case 0x04: return lang === 0x0404 ? 950 : 936;
    case 0x12: return 949;
    case 0x1e: return 874;
    default: return 1252;
  }
}

function skipEntries(r: R, ver: InnoVersion, h: InnoHeader): void {
  const isx = ver.isx, c = h.counts;
  for (let i = 0; i < c.message; i++) { r.str(); r.str(); r.u32(); }
  for (let i = 0; i < c.permission; i++) r.str();
  for (let i = 0; i < c.type; i++) {
    r.str(); r.str();
    if (ge(ver, 4, 0, 1)) r.str();
    if (ge(ver, 4, 0, 0) || (isx && ge(ver, 1, 3, 24))) r.str();
    winver(r, ver);
    r.flags(1);
    if (ge(ver, 4, 0, 3)) r.u8();
    if (ge(ver, 4, 0, 0)) r.u64(); else r.u32();
  }
  for (let i = 0; i < c.component; i++) {
    r.str(); r.str(); r.str();
    if (ge(ver, 4, 0, 1)) r.str();
    if (ge(ver, 4, 0, 0) || (isx && ge(ver, 1, 3, 24))) r.str();
    if (ge(ver, 4, 0, 0)) r.u64(); else r.u32();
    if (ge(ver, 4, 0, 0) || (isx && ge(ver, 3, 0, 3))) r.u32();
    if (ge(ver, 4, 0, 0) || (isx && ge(ver, 3, 0, 4))) r.u8();
    winver(r, ver);
    r.flags(ge(ver, 4, 2, 3) ? 5 : ge(ver, 3, 0, 8) || (isx && ge(ver, 3, 0, 6, 1)) ? 4 : 3);
    if (ge(ver, 4, 0, 0)) r.u64();
    else if (ge(ver, 2, 0, 0) || (isx && ge(ver, 1, 3, 24))) r.u32();
  }
  for (let i = 0; i < c.task; i++) {
    r.str(); r.str(); r.str(); r.str();
    if (ge(ver, 4, 0, 1)) r.str();
    if (ge(ver, 4, 0, 0) || (isx && ge(ver, 1, 3, 24))) r.str();
    if (ge(ver, 4, 0, 0) || (isx && ge(ver, 3, 0, 3))) r.u32();
    if (ge(ver, 4, 0, 0) || (isx && ge(ver, 3, 0, 4))) r.u8();
    winver(r, ver);
    r.flags(count(true, true, ge(ver, 2, 0, 5), ge(ver, 2, 0, 6), ge(ver, 4, 2, 3)));
  }
  for (let i = 0; i < c.directory; i++) {
    if (lt(ver, 1, 3, 0)) r.u32();
    r.str();
    conditionData(r, ver);
    if (ge(ver, 4, 0, 11) && lt(ver, 4, 1, 0)) r.str();
    if (ge(ver, 2, 0, 11)) r.u32();
    winver(r, ver);
    if (ge(ver, 4, 1, 0)) r.u16();
    r.flags(ge(ver, 5, 2, 0) ? 5 : 3);
  }
}

export interface InnoFile { path: string; location: number; userFile: boolean }

function readFile(r: R, ver: InnoVersion, cp: number): InnoFile {
  const isx = ver.isx;
  if (lt(ver, 1, 3, 0)) r.u32();
  r.str(); // source
  const dest = decodeStr(r.str(), ver, cp);
  r.str(); // font
  if (ge(ver, 5, 2, 5)) r.str();
  conditionData(r, ver);
  winver(r, ver);
  const location = r.u32();
  r.u32(); // attributes
  if (ge(ver, 4, 0, 0)) r.u64(); else r.u32();
  if (lt(ver, 3, 0, 5)) r.u8();
  if (ge(ver, 4, 1, 0)) r.u16();
  r.flags(count(true, true, true, true, true, true, true, lt(ver, 2, 0, 0) && !isx, true, true, ge(ver, 1, 2, 5), ge(ver, 1, 2, 6),
    ge(ver, 1, 3, 21), ge(ver, 1, 3, 21), ge(ver, 1, 3, 25), ge(ver, 2, 0, 5), ge(ver, 3, 0, 1), ge(ver, 3, 0, 5), ge(ver, 3, 0, 5), ge(ver, 3, 0, 5),
    ge(ver, 4, 0, 0) || (isx && ge(ver, 3, 0, 6, 1)), ge(ver, 4, 0, 5), ge(ver, 4, 1, 8), ge(ver, 4, 2, 1), ge(ver, 4, 2, 5), ge(ver, 5, 0, 3),
    ge(ver, 5, 1, 0), ge(ver, 5, 1, 2), ge(ver, 5, 1, 2), ge(ver, 5, 2, 0), ge(ver, 5, 2, 0), ge(ver, 5, 2, 0), ge(ver, 5, 2, 5)));
  const type = r.u8();
  return { path: dest, location, userFile: type === 0 };
}

export type InnoFilter = 0 | 4108 | 5200 | 5309;
export interface InnoData {
  firstSlice: number; lastSlice: number; chunkOffset: number; fileOffset: number; size: number; chunkSize: number;
  checksum: { type: 'adler32' | 'crc32' | 'md5' | 'sha1' | 'sha256'; value: Uint8Array };
  compressed: boolean; bzipped: boolean; encrypted: boolean; filter: InnoFilter;
}

function readData(r: R, ver: InnoVersion): InnoData {
  let firstSlice = r.u32(), lastSlice = r.u32();
  if (lt(ver, 4, 0, 0)) { firstSlice = Math.max(0, firstSlice - 1); lastSlice = Math.max(0, lastSlice - 1); }
  const chunkOffset = r.u32();
  const fileOffset = ge(ver, 4, 0, 1) ? r.u64() : 0;
  let size: number, chunkSize: number;
  if (ge(ver, 4, 0, 0)) { size = r.u64(); chunkSize = r.u64(); } else { size = r.u32(); chunkSize = r.u32(); }
  let checksum: InnoData['checksum'];
  const take = (n: number) => { const s = r.u.slice(r.p, r.p + n); r.skip(n); return s; };
  if (ge(ver, 6, 4, 0)) checksum = { type: 'sha256', value: take(32) };
  else if (ge(ver, 5, 3, 9)) checksum = { type: 'sha1', value: take(20) };
  else if (ge(ver, 4, 2, 0)) checksum = { type: 'md5', value: take(16) };
  else if (ge(ver, 4, 0, 1)) checksum = { type: 'crc32', value: take(4) };
  else checksum = { type: 'adler32', value: take(4) };
  r.skip(8); // filetime
  r.skip(8); // file version
  const names: (string | null)[] = ['vi', 'vn'];
  if (ge(ver, 2, 0, 17) && lt(ver, 4, 0, 1)) names.push('bzip');
  if (ge(ver, 4, 0, 10)) names.push(null);
  if (ge(ver, 4, 1, 0)) names.push(null);
  if (ge(ver, 4, 1, 8)) names.push('call');
  if (ge(ver, 4, 2, 0)) names.push(null);
  if (ge(ver, 4, 2, 2)) names.push('encrypted');
  if (ge(ver, 4, 2, 5)) names.push('compressed');
  if (ge(ver, 5, 1, 13)) names.push(null);
  if (ge(ver, 5, 5, 7) && lt(ver, 6, 3, 0)) names.push(null, null);
  const bytes = Math.ceil(names.length / 8), raw: number[] = [];
  for (let i = 0; i < bytes; i++) raw.push(r.u8());
  if (bytes === 3) r.u8();
  const has = (n: string) => { const i = names.indexOf(n); return i >= 0 && ((raw[i >> 3]! >> (i & 7)) & 1) === 1; };
  if (ge(ver, 6, 3, 0)) r.u8(); // sign mode
  const call = has('call');
  return {
    firstSlice, lastSlice, chunkOffset, fileOffset, size, chunkSize, checksum,
    compressed: lt(ver, 4, 2, 5) || has('compressed') || has('bzip'), bzipped: has('bzip'), encrypted: has('encrypted'),
    filter: !call ? 0 : lt(ver, 5, 2, 0) ? 4108 : lt(ver, 5, 3, 9) ? 5200 : 5309,
  };
}

function wizardAndDlls(r: R, ver: InnoVersion, h: InnoHeader): void {
  const images = () => { const n = ge(ver, 5, 6, 0) ? r.u32() : 1; for (let i = 0; i < n; i++) r.str(); };
  images();
  if (ge(ver, 2, 0, 0) || ver.isx) images();
  if (h.compression === 'bzip2' || (h.compression === 'lzma1' && ver.v === V(4, 1, 5)) || (h.compression === 'zlib' && ge(ver, 4, 2, 6))) r.str();
  if (h.encryption && lt(ver, 6, 4, 0)) r.str();
}

/** Icons, INI, registry, delete, run entries: skipped exactly, to check the layout. */
function skipTail(r: R, ver: InnoVersion, h: InnoHeader): void {
  const isx = ver.isx, c = h.counts;
  for (let i = 0; i < c.icon; i++) {
    if (lt(ver, 1, 3, 0)) r.u32();
    r.str(); r.str(); r.str(); r.str(); r.str(); r.str();
    conditionData(r, ver);
    if (ge(ver, 5, 3, 5)) r.str();
    if (ge(ver, 6, 1, 0)) r.skip(16);
    winver(r, ver);
    r.u32();
    if (ge(ver, 1, 3, 24)) r.u32();
    if (ge(ver, 1, 3, 15)) r.u8();
    if (ge(ver, 2, 0, 7)) r.u16();
    r.flags(count(true, lt(ver, 1, 3, 26), true, true, ge(ver, 5, 0, 3) && lt(ver, 6, 3, 0), ge(ver, 5, 4, 2), ge(ver, 5, 5, 0), ge(ver, 6, 1, 0)));
  }
  for (let i = 0; i < c.ini; i++) {
    if (lt(ver, 1, 3, 0)) r.u32();
    r.str(); r.str(); r.str(); r.str();
    conditionData(r, ver);
    winver(r, ver);
    r.flags(5);
  }
  for (let i = 0; i < c.registry; i++) {
    if (lt(ver, 1, 3, 0)) r.u32();
    r.str(); r.str(); r.str();
    conditionData(r, ver);
    if (ge(ver, 4, 0, 11) && lt(ver, 4, 1, 0)) r.str();
    winver(r, ver);
    r.u32();
    if (ge(ver, 4, 1, 0)) r.u16();
    r.u8();
    r.flags(count(true, true, true, true, true, ge(ver, 1, 2, 6), ge(ver, 1, 3, 9), ge(ver, 1, 3, 9), ge(ver, 1, 3, 12), ge(ver, 1, 3, 16), ge(ver, 5, 1, 0), ge(ver, 5, 1, 0)));
  }
  for (const n of [c.delete, c.uninstallDelete]) for (let i = 0; i < n; i++) {
    if (lt(ver, 1, 3, 0)) r.u32();
    r.str();
    conditionData(r, ver);
    winver(r, ver);
    r.u8();
  }
  for (const n of [c.run, c.uninstallRun]) for (let i = 0; i < n; i++) {
    if (lt(ver, 1, 3, 0)) r.u32();
    r.str(); r.str(); r.str();
    if (ge(ver, 1, 3, 9)) r.str();
    if (ge(ver, 2, 0, 2)) r.str();
    if (ge(ver, 5, 1, 13)) r.str();
    if (ge(ver, 2, 0, 0) || isx) r.str();
    conditionData(r, ver);
    winver(r, ver);
    if (ge(ver, 1, 3, 24)) r.u32();
    r.u8();
    r.flags(count(ge(ver, 1, 2, 3), ge(ver, 1, 3, 9) || (isx && ge(ver, 1, 3, 8)), ge(ver, 2, 0, 0), ge(ver, 2, 0, 0), ge(ver, 2, 0, 0), ge(ver, 2, 0, 0),
      ge(ver, 2, 0, 8), ge(ver, 5, 1, 10), ge(ver, 5, 1, 10), ge(ver, 5, 2, 0), ge(ver, 6, 1, 0), ge(ver, 6, 3, 0)));
  }
}

export interface InnoSetupInfo { version: InnoVersion; header: InnoHeader; files: InnoFile[]; data: InnoData[] }

/** Parse both header blocks (already decompressed). Throws on a layout that does not fit the version. */
export function parseInnoSetup(block1: Uint8Array, block2: Uint8Array, version: InnoVersion): InnoSetupInfo {
  const r = new R(block1);
  const h = readHeader(r, version);
  const cps: number[] = [];
  for (let i = 0; i < h.counts.language; i++) cps.push(skipLanguage(r, version));
  const cp = version.unicode ? 0 : cps.includes(1252) || !cps.length ? 1252 : cps[0]!;
  h.baseFilename = decodeStr(h.baseRaw, version, cp);
  if (lt(version, 4, 0, 0)) wizardAndDlls(r, version, h);
  skipEntries(r, version, h);
  const files: InnoFile[] = [];
  for (let i = 0; i < h.counts.file; i++) files.push(readFile(r, version, cp));
  skipTail(r, version, h);
  if (ge(version, 4, 0, 0)) wizardAndDlls(r, version, h);
  if (!r.end) throw new Error('Inno Setup: лишние данные после заголовка');
  // sanity: every file points into the data list or is external
  const r2 = new R(block2), data: InnoData[] = [];
  for (let i = 0; i < h.counts.data; i++) data.push(readData(r2, version));
  if (!r2.end) throw new Error('Inno Setup: лишние данные после списка данных');
  for (const f of files) if (f.location !== 0xffffffff && f.location >= data.length && f.userFile) throw new Error('Inno Setup: неверная ссылка на данные');
  if (h.counts.file > 0x100000 || h.counts.data > 0x100000) throw new Error('Inno Setup: неверные счётчики');
  return { version, header: h, files, data };
}

/** Destination path of a file: {app}\x → app/x, other constants keep their name; unsafe characters become '$'. */
export function innoPath(dest: string): string {
  let out = '';
  for (let i = 0; i < dest.length; i++) {
    const ch = dest[i]!;
    if (ch === '{') {
      if (dest[i + 1] === '{') { out += '{'; i++; continue; }
      let depth = 1, j = i + 1;
      for (; j < dest.length && depth; j++) { if (dest[j] === '{') depth++; else if (dest[j] === '}') depth--; }
      out += dest.slice(i + 1, j - 1).replace(/[:*?"<>|{}\\/]/g, '$');
      i = j - 1;
      continue;
    }
    out += ch === '\\' ? '/' : /[:*?"<>|]/.test(ch) ? '$' : ch;
  }
  return out.replace(/\/+/g, '/').replace(/^\//, '');
}

/**
 * Inno Setup 6.4 and later, by data string: the layouts are computed from the packed records of Inno Setup's own
 * Shared.Struct.pas of each release (strings, ANSI strings, then the fixed part of the record). Columns:
 * id; header [strings, ansi strings, fixed bytes]; offsets of the counts Language, CustomMessage, Permission, Type, Component,
 * Task, Dir, ISSigKey, File, FileLocation in the fixed part (-1: absent); offset of CompressMethod; of SlicesPerDisk;
 * entries before the files [strings, ansi, fixed] for those count kinds; file entry [strings, ansi, fixed, LocationEntry,
 * FileType]; location entry [size, FirstSlice, StartOffset, its size, ChunkSuboffset, OriginalSize, ChunkCompressedSize,
 * SHA-256, Flags, bit CallInstructionOptimized, bit ChunkEncrypted, bit ChunkCompressed]; size of the encryption header
 * after the data string (0: none); 64-bit block sizes; slice file id; index of BaseFilename among the strings (-1: gone in 7.x).
 */
type Modern = [string, number[], number[], number, number, number[][], number[], number[], number, boolean, string, number];
const MODERN: Modern[] = [
  ["Inno Setup Setup Data (6.4.0.1)", [32, 4, 177], [0, 4, 8, 12, 16, 20, 24, -1, 28, 32], 160, 150, [[6,4,21],[2,0,4],[0,1,0],[4,0,30],[5,0,42],[6,0,26],[7,0,27],[0,0,0]], [10, 0, 43, 20, 42], [87, 0, 8, 4, 12, 20, 28, 36, 84, 4, 6, 7], 0, false, "idska32", 12],
  ["Inno Setup Setup Data (6.4.2)", [33, 4, 177], [0, 4, 8, 12, 16, 20, 24, -1, 28, 32], 160, 150, [[6,4,21],[2,0,4],[0,1,0],[4,0,30],[5,0,42],[6,0,26],[7,0,27],[0,0,0]], [10, 0, 43, 20, 42], [87, 0, 8, 4, 12, 20, 28, 36, 84, 4, 6, 7], 0, false, "idska32", 12],
  ["Inno Setup Setup Data (6.4.3)", [33, 4, 177], [0, 4, 8, 12, 16, 20, 24, -1, 28, 32], 160, 150, [[6,4,21],[2,0,4],[0,1,0],[4,0,30],[5,0,42],[6,0,26],[7,0,27],[0,0,0]], [10, 0, 43, 20, 42], [85, 0, 8, 4, 12, 20, 28, 36, 84, 2, 3, 4], 0, false, "idska32", 12],
  ["Inno Setup Setup Data (6.5.0)", [34, 4, 133], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 116, 106, [[6,4,21],[2,0,4],[0,1,0],[4,0,30],[5,0,42],[6,0,26],[7,0,27],[3,0,0]], [15, 1, 77, 53, 76], [85, 0, 8, 4, 12, 20, 28, 36, 84, 2, 3, 4], 49, false, "idska32", 12],
  ["Inno Setup Setup Data (6.5.2)", [34, 4, 141], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 124, 114, [[6,4,21],[2,0,4],[0,1,0],[4,0,30],[5,0,42],[6,0,26],[7,0,27],[3,0,0]], [15, 1, 77, 53, 76], [89, 0, 8, 8, 16, 24, 32, 40, 88, 2, 3, 4], 49, false, "idskb32", 12],
  ["Inno Setup Setup Data (6.6.0)", [34, 4, 149], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 132, 122, [[4,4,19],[2,0,4],[0,1,0],[4,0,30],[5,0,42],[6,0,26],[7,0,27],[3,0,0]], [15, 1, 77, 53, 76], [89, 0, 8, 8, 16, 24, 32, 40, 88, 2, 3, 4], 49, false, "idskb32", 12],
  ["Inno Setup Setup Data (6.6.1)", [34, 4, 150], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 133, 123, [[4,4,19],[2,0,4],[0,1,0],[4,0,30],[5,0,42],[6,0,26],[7,0,27],[3,0,0]], [15, 1, 77, 53, 76], [89, 0, 8, 8, 16, 24, 32, 40, 88, 2, 3, 4], 49, false, "idskb32", 12],
  ["Inno Setup Setup Data (6.7.0)", [39, 4, 162], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 143, 133, [[4,4,19],[2,0,4],[0,1,0],[4,0,30],[5,0,39],[6,0,23],[7,0,27],[3,0,0]], [15, 1, 80, 53, 79], [89, 0, 8, 8, 16, 24, 32, 40, 88, 2, 3, 4], 49, true, "idskb32", 12],
  ["Inno Setup Setup Data (7.0.0.1)", [39, 4, 162], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 143, 133, [[4,4,19],[2,0,4],[0,1,0],[4,0,30],[5,0,39],[6,0,23],[7,0,27],[3,0,0]], [15, 1, 80, 53, 79], [89, 0, 8, 8, 16, 24, 32, 40, 88, 2, 3, 4], 49, true, "idskb32", 12],
  ["Inno Setup Setup Data (7.0.0.3)", [39, 4, 166], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 147, 137, [[4,4,19],[2,0,4],[0,1,0],[4,0,30],[5,0,39],[6,0,23],[7,0,27],[3,0,0]], [15, 1, 81, 53, 80], [89, 0, 8, 8, 16, 24, 32, 40, 88, 2, 3, 4], 49, true, "idskb32", 12],
  ["Inno Setup Setup Data (7.1.1)", [38, 4, 166], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 147, 137, [[4,4,19],[2,0,4],[0,1,0],[4,0,30],[5,0,39],[6,0,23],[7,0,27],[3,0,0]], [15, 1, 81, 53, 80], [89, 0, 8, 8, 16, 24, 32, 40, 88, 2, 3, 4], 49, true, "idskb32", -1],
  ["Inno Setup Setup Data (7.2.0)", [38, 4, 166], [0, 4, 8, 12, 16, 20, 24, 28, 32, 36], 147, 137, [[4,4,19],[2,0,4],[0,1,0],[4,0,30],[5,0,39],[6,0,23],[7,0,27],[3,0,0]], [15, 1, 81, 53, 80], [89, 0, 8, 8, 16, 24, 32, 40, 88, 2, 3, 4], 49, true, "idskb32", -1],
];

export interface ModernLayout { encHeader: number; block64: boolean; sliceId: string }

export function modernLayout(text: string): ModernLayout | null {
  const m = MODERN.find((r) => r[0] === text);
  return m ? { encHeader: m[8], block64: m[9], sliceId: m[10] } : null;
}

/** Headers of Inno Setup 6.4+ (see MODERN). */
export function parseModernInnoSetup(block1: Uint8Array, block2: Uint8Array, version: InnoVersion): InnoSetupInfo {
  const m = MODERN.find((r) => r[0] === version.text)!;
  const [, hdr, cnt, cmOff, spdOff, ents, fe, loc] = m;
  const r = new R(block1);
  const strs = (n: number) => { const out: Uint8Array[] = []; for (let i = 0; i < n; i++) out.push(r.str()); return out; };
  const hs = strs(hdr[0]! + hdr[1]!);
  const tail = r.u.subarray(r.p, r.p + hdr[2]!);
  r.skip(hdr[2]!);
  const at = (o: number) => (o < 0 ? 0 : (tail[o]! | (tail[o + 1]! << 8) | (tail[o + 2]! << 16) | (tail[o + 3]! << 24)) >>> 0);
  const counts = cnt.map(at);
  if (counts.some((c) => c > 0x100000)) throw new Error('Inno Setup: неверные счётчики');
  const compression = (['stored', 'zlib', 'bzip2', 'lzma1', 'lzma2', 'zstd'] as const)[tail[cmOff]!] ?? 'unknown';
  for (let k = 0; k < 8; k++) for (let i = 0; i < counts[k]!; i++) { strs(ents[k]![0]! + ents[k]![1]!); r.skip(ents[k]![2]!); }
  const files: InnoFile[] = [];
  for (let i = 0; i < counts[8]!; i++) {
    const s = strs(fe[0]! + fe[1]!);
    const t = r.u.subarray(r.p, r.p + fe[2]!);
    r.skip(fe[2]!);
    const location = (t[fe[3]!]! | (t[fe[3]! + 1]! << 8) | (t[fe[3]! + 2]! << 16) | (t[fe[3]! + 3]! << 24)) >>> 0;
    files.push({ path: decodeStr(s[1]!, version), location, userFile: t[fe[4]!] === 0 });
  }
  const r2 = new R(block2), data: InnoData[] = [];
  const [size, oFirst, oStart, startSize, oSub, oOrig, oComp, oHash, oFlags, bCall, bEnc, bComp] = loc as [number, number, number, number, number, number, number, number, number, number, number, number];
  for (let i = 0; i < counts[9]!; i++) {
    const u = r2.u.subarray(r2.p, r2.p + size);
    r2.skip(size);
    const q = new R(u);
    const rd = (o: number, n: number) => { q.p = o; return n === 8 ? q.u64() : q.u32(); };
    const flags = u[oFlags]! | (u[oFlags + 1]! << 8);
    const firstSlice = rd(oFirst, 4);
    data.push({
      firstSlice, lastSlice: rd(oFirst + 4, 4), chunkOffset: rd(oStart, startSize), fileOffset: rd(oSub, 8), size: rd(oOrig, 8), chunkSize: rd(oComp, 8),
      checksum: { type: 'sha256', value: u.slice(oHash, oHash + 32) },
      compressed: ((flags >> bComp) & 1) === 1, bzipped: false, encrypted: ((flags >> bEnc) & 1) === 1, filter: (flags >> bCall) & 1 ? 5309 : 0,
    });
  }
  if (!r2.end) throw new Error('Inno Setup: лишние данные после списка данных');
  const header: InnoHeader = {
    baseFilename: m[11] >= 0 ? decodeStr(hs[m[11]]!, version) : '', compression: compression as InnoHeader['compression'], slicesPerDisk: at(spdOff), encryption: false,
    counts: { language: counts[0]!, message: counts[1]!, permission: counts[2]!, type: counts[3]!, component: counts[4]!, task: counts[5]!, directory: counts[6]!, file: counts[8]!,
      data: counts[9]!, icon: 0, ini: 0, registry: 0, delete: 0, uninstallDelete: 0, run: 0, uninstallRun: 0 },
  };
  for (const f of files) if (f.userFile && f.location >= data.length) throw new Error('Inno Setup: неверная ссылка на данные');
  return { version, header, files, data };
}
