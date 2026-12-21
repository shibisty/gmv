// Synthetic UE5 zen packages (UE 5.3+ layout) and the global ScriptObjects chunk, for tests; plus a writer of
// unversioned property headers.

class W {
  b: number[] = [];
  u8(v: number) { this.b.push(v & 255); return this; }
  u16(v: number) { return this.u8(v).u8(v >> 8); }
  u32(v: number) { for (let i = 0; i < 4; i++) this.b.push((v >>> (8 * i)) & 255); return this; }
  i32(v: number) { return this.u32(v >>> 0); }
  u64(v: number | bigint) { let x = BigInt.asUintN(64, BigInt(v)); for (let i = 0; i < 8; i++) { this.b.push(Number(x & 255n)); x >>= 8n; } return this; }
  f32(v: number) { const t = new DataView(new ArrayBuffer(4)); t.setFloat32(0, v, true); return this.bytes(new Uint8Array(t.buffer)); }
  f64(v: number) { const t = new DataView(new ArrayBuffer(8)); t.setFloat64(0, v, true); return this.bytes(new Uint8Array(t.buffer)); }
  bytes(u: ArrayLike<number>) { for (let i = 0; i < u.length; i++) this.b.push(u[i]!); return this; }
  fstring(s: string) { if (!s) return this.i32(0); if (/^[\x00-\xff]*$/.test(s)) { this.i32(s.length + 1); for (const c of s) this.u8(c.charCodeAt(0)); return this.u8(0); } this.i32(-(s.length + 1)); for (const c of s) this.u16(c.charCodeAt(0)); return this.u16(0); }
  get length() { return this.b.length; }
  get out() { return Uint8Array.from(this.b); }
}
export { W as ZenWriter };

/** LoadNameBatch format; non-Latin-1 names are written as UTF-16. */
export function nameBatch(names: string[]): Uint8Array {
  const w = new W().u32(names.length);
  if (!names.length) return w.out;
  const data = new W();
  for (const n of names) {
    if (/^[\x00-\xff]*$/.test(n)) for (const c of n) data.u8(c.charCodeAt(0));
    else { if (data.length & 1) data.u8(0); for (const c of n) data.u16(c.charCodeAt(0)); }
  }
  w.u32(data.length).u64(0xc164000000000000n);
  for (let i = 0; i < names.length; i++) w.u64(i + 1);
  for (const n of names) { const wide = !/^[\x00-\xff]*$/.test(n); const h = n.length | (wide ? 0x8000 : 0); w.u8(h >> 8).u8(h); }
  return w.bytes(data.b).out;
}

/** Global ScriptObjects chunk: [name, globalIndex, outerIndex]. */
export function writeScriptObjects(objs: Array<[string, bigint, bigint]>): Uint8Array {
  const names = [...new Set(objs.map((o) => o[0]))];
  const w = new W().bytes(nameBatch(names)).i32(objs.length);
  for (const [n, g, o] of objs) w.u32(names.indexOf(n) | 0x80000000).u32(0).u64(g).u64(o).u64(0xffffffffffffffffn);
  return w.out;
}

export interface ZenTestExport {
  name: string; classIndex: bigint; data: Uint8Array; outer?: bigint;
  /** Archetype (TemplateIndex) and public export hash. */
  template?: bigint; publicHash?: bigint;
}

export interface ZenTestPackage {
  name: string;
  /** Extra names used by the export data (FName indices: see `nameIndex`). */
  names?: string[];
  imports?: bigint[];
  importedPackages?: string[];
  /** FName numbers of the imported package names (0: none, N: suffix _N-1). */
  importedNumbers?: number[];
  importedHashes?: bigint[];
  exports: ZenTestExport[];
  bulk?: Array<{ offset: number; size: number; flags?: number }>;
}

/** Index of a name in the package written for `p` (package name first, then `p.names`, then export names). */
export const packageNames = (p: ZenTestPackage): string[] => [...new Set([p.name, ...(p.names ?? []), ...p.exports.map((e) => e.name)])];

export function writeZenPackage(p: ZenTestPackage): Uint8Array {
  const names = packageNames(p);
  const imports = p.imports ?? [], hashes = p.importedHashes ?? [];
  const w = new W();
  // summary placeholder (0x34 bytes)
  for (let i = 0; i < 0x34; i++) w.u8(0);
  w.bytes(nameBatch(names));
  // bulk data map: padding size 0, map size, entries
  const bulk = p.bulk ?? [];
  w.u64(0).u64(bulk.length * 32);
  for (const b of bulk) w.u64(b.offset).u64(-1).u64(b.size).u32(b.flags ?? 0x10501).u32(0);
  const hashesOff = w.length;
  for (const h of hashes) w.u64(h);
  const importOff = w.length;
  for (const i of imports) w.u64(i);
  const exportOff = w.length;
  let cooked = 0;
  p.exports.forEach((e, i) => {
    w.u64(cooked).u64(e.data.length).u32(names.indexOf(e.name)).u32(0).u64(e.outer ?? -1).u64(e.classIndex).u64(-1).u64(e.template ?? -1).u64(e.publicHash ?? 0x1000 + i).u32(i === 0 ? 3 : 8).u32(0);
    cooked += e.data.length;
  });
  const bundleOff = w.length;
  p.exports.forEach((_, i) => w.u32(i).u32(0));
  p.exports.forEach((_, i) => w.u32(i).u32(1));
  const depHeadersOff = w.length;
  w.i32(0).u32(0).u32(0).u32(0).u32(0);
  const depEntriesOff = w.length;
  const importedNamesOff = w.length;
  const pkgs = p.importedPackages ?? [];
  w.bytes(nameBatch(pkgs));
  for (let i = 0; i < pkgs.length; i++) w.u32(p.importedNumbers?.[i] ?? 0);
  const headerSize = w.length;
  for (const e of p.exports) w.bytes(e.data);
  w.u32(0x9e2a83c1);
  const out = w.out;
  const d = new DataView(out.buffer);
  const set = (o: number, v: number) => d.setUint32(o, v, true);
  set(0, 0); set(4, headerSize); set(8, 0); set(12, 0); set(16, 0x80000000); set(0x14, headerSize);
  set(0x18, hashesOff); set(0x1c, importOff); set(0x20, exportOff); set(0x24, bundleOff); set(0x28, depHeadersOff); set(0x2c, depEntriesOff); set(0x30, importedNamesOff);
  return out;
}

/**
 * Unversioned property header for the given schema indices (ascending); indices in `zeroes` are flagged as zero
 * (no value follows for them). Values are appended by the caller.
 */
export function unversionedHeader(indices: number[], zeroes: ReadonlySet<number> = new Set()): W {
  const w = new W();
  if (!indices.length) return w.u16(0x100);
  // fragments: runs of consecutive indices
  const frags: Array<{ skip: number; vals: number[] }> = [];
  let prev = -1;
  for (const i of indices) {
    if (frags.length && i === prev + 1 && frags.at(-1)!.vals.length < 127) frags.at(-1)!.vals.push(i);
    else frags.push({ skip: i - prev - 1, vals: [i] });
    prev = i;
  }
  const bits: boolean[] = [];
  frags.forEach((f, k) => {
    const z = f.vals.some((v) => zeroes.has(v));
    if (z) for (const v of f.vals) bits.push(zeroes.has(v));
    w.u16(f.skip | (z ? 0x80 : 0) | (k === frags.length - 1 ? 0x100 : 0) | (f.vals.length << 9));
  });
  if (bits.length) {
    const n = bits.length <= 8 ? 1 : bits.length <= 16 ? 2 : Math.ceil(bits.length / 32) * 4;
    const m = new Uint8Array(n);
    bits.forEach((b, i) => { if (b) m[i >> 3]! |= 1 << (i & 7); });
    w.bytes(m);
  }
  return w;
}
