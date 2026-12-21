// Zen packages of UE5 IoStore containers (ExportBundleData chunks; UE 5.3+ layout as in S.T.A.L.K.E.R. 2):
// FZenPackageSummary, name batch, bulk data map, import map (FPackageObjectIndex), export map (72-byte entries),
// export bundle entries; exports follow the header in bundle order. Script imports resolve through the global
// ScriptObjects chunk (global.utoc).

export class ZenError extends Error {}
const fail = (what: string): never => { throw new ZenError(`пакет UE5: ${what}`); };

const dv = (u: Uint8Array) => new DataView(u.buffer, u.byteOffset, u.byteLength);

/** LoadNameBatch: u32 count, u32 string bytes, u64 hash version, u64 hashes, u16 BE headers (bit 15 = UTF-16), strings. */
export function readNameBatch(u: Uint8Array, p: number): { names: string[]; end: number } {
  const d = dv(u);
  const n = d.getUint32(p, true);
  if (n === 0) return { names: [], end: p + 4 };
  const bytes = d.getUint32(p + 4, true);
  p += 16 + n * 8;
  const heads = p;
  let s = p + n * 2;
  const end = s + bytes;
  const names: string[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const h = (u[heads + i * 2]! << 8) | u[heads + i * 2 + 1]!;
    const len = h & 0x7fff;
    let str = '';
    if (h & 0x8000) {
      if ((s - heads) & 1) s++;
      for (let k = 0; k < len; k++) str += String.fromCharCode(u[s + k * 2]! | (u[s + k * 2 + 1]! << 8));
      s += len * 2;
    } else {
      for (let k = 0; k < len; k++) str += String.fromCharCode(u[s + k]!);
      s += len;
    }
    names[i] = str;
  }
  return { names, end };
}

/** FPackageObjectIndex: 62-bit value + type (0 export, 1 script import, 2 package import, 3 null). */
export type ObjectIndex = bigint;
export const NULL_INDEX: ObjectIndex = 0xffffffffffffffffn;
export const indexType = (i: ObjectIndex): number => Number(i >> 62n);

export interface ScriptObject { name: string; outer: ObjectIndex; cdoClass: ObjectIndex }

/** The global ScriptObjects chunk: native classes, structs, enums, CDOs by FPackageObjectIndex. */
export class ScriptObjects {
  readonly byIndex = new Map<ObjectIndex, ScriptObject>();
  constructor(u: Uint8Array) {
    const { names, end } = readNameBatch(u, 0);
    const d = dv(u);
    const n = d.getInt32(end, true);
    for (let i = 0, p = end + 4; i < n; i++, p += 32) {
      const ni = d.getUint32(p, true) & 0x3fffffff, num = d.getUint32(p + 4, true);
      const name = (names[ni] ?? '?') + (num ? `_${num - 1}` : '');
      this.byIndex.set(d.getBigUint64(p + 8, true), { name, outer: d.getBigUint64(p + 16, true), cdoClass: d.getBigUint64(p + 24, true) });
    }
  }
  name(i: ObjectIndex): string | null { return this.byIndex.get(i)?.name ?? null; }
  /** Full path: /Script/Engine.Texture2D. */
  path(i: ObjectIndex): string | null {
    const o = this.byIndex.get(i);
    if (!o) return null;
    const outer = o.outer !== NULL_INDEX ? this.path(o.outer) : null;
    return outer ? `${outer}.${o.name}` : o.name;
  }
}

export interface ZenExport {
  index: number;
  name: string;
  outer: ObjectIndex;
  classIndex: ObjectIndex;
  superIndex: ObjectIndex;
  templateIndex: ObjectIndex;
  publicHash: bigint;
  flags: number;
  /** Offset and size of the serialized object in the package bytes. */
  offset: number;
  size: number;
}

export interface BulkEntry { offset: number; duplicateOffset: number; size: number; flags: number }

export interface ZenPackage {
  name: string;
  flags: number;
  names: string[];
  imports: ObjectIndex[];
  exports: ZenExport[];
  bulk: BulkEntry[];
  importedPackages: string[];
  /** Public export hashes of other packages referenced by package imports. */
  importedHashes: bigint[];
  bytes: Uint8Array;
}

/** What an import refers to: a native object (/Script/Engine.Texture2D) or an export of another package. */
export type ImportTarget = { script: string } | { package: string; hash: bigint } | null;

export function resolveImport(pkg: ZenPackage, i: number, so: ScriptObjects | null): ImportTarget {
  const v = pkg.imports[i];
  return v === undefined ? null : resolveIndex(pkg, v, so);
}

/** Target of an FPackageObjectIndex of the import kinds (script object or another package's public export). */
export function resolveIndex(pkg: ZenPackage, v: ObjectIndex, so: ScriptObjects | null): ImportTarget {
  if (v === NULL_INDEX) return null;
  const t = indexType(v);
  if (t === 1) { const path = so?.path(v); return path ? { script: path } : null; }
  if (t === 2) {
    // UE 5.3+: FPackageImportReference = imported package index << 32 | imported public export hash index
    const lo = Number(v & 0xffffffffn), hi = Number((v >> 32n) & 0x3fffffffn);
    const name = pkg.importedPackages[hi], hash = pkg.importedHashes[lo];
    return name !== undefined && hash !== undefined ? { package: name, hash } : null;
  }
  return null;
}

export function parseZenPackage(u: Uint8Array): ZenPackage {
  const d = dv(u);
  if (u.length < 0x38) fail('слишком короткий');
  const hasVersioning = d.getUint32(0, true), headerSize = d.getUint32(4, true);
  if (hasVersioning) fail('пакет с версиями (не cooked)');
  if (headerSize > u.length) fail('размер заголовка');
  const nameIdx = d.getUint32(8, true) & 0x3fffffff, nameNum = d.getUint32(12, true);
  const flags = d.getUint32(16, true);
  const hashesOff = d.getInt32(0x18, true), importMapOff = d.getInt32(0x1c, true), exportMapOff = d.getInt32(0x20, true), bundleOff = d.getInt32(0x24, true);
  const depHeadersOff = d.getInt32(0x28, true), importedNamesOff = d.getInt32(0x30, true);
  const { names, end } = readNameBatch(u, 0x34);
  const nm = (i: number, n: number) => (names[i & 0x3fffffff] ?? fail(`имя ${i}`)) + (n ? `_${n - 1}` : '');
  // bulk data map: u64 padding size, padding, i64 map size, 32-byte entries
  const bulk: BulkEntry[] = [];
  let p = end;
  const pad = Number(d.getBigUint64(p, true));
  p += 8 + pad;
  const mapSize = Number(d.getBigInt64(p, true));
  p += 8;
  for (let q = p; q < p + mapSize; q += 32) {
    bulk.push({ offset: Number(d.getBigInt64(q, true)), duplicateOffset: Number(d.getBigInt64(q + 8, true)), size: Number(d.getBigInt64(q + 16, true)), flags: d.getUint32(q + 24, true) });
  }
  const importedHashes: bigint[] = [];
  for (let q = hashesOff; q < importMapOff; q += 8) importedHashes.push(d.getBigUint64(q, true));
  const imports: ObjectIndex[] = [];
  for (let q = importMapOff; q < exportMapOff; q += 8) imports.push(d.getBigUint64(q, true));
  const raw: Array<Omit<ZenExport, 'offset' | 'size'> & { cooked: number; size: number }> = [];
  for (let q = exportMapOff, i = 0; q + 72 <= bundleOff; q += 72, i++) {
    raw.push({
      index: i, cooked: Number(d.getBigUint64(q, true)), size: Number(d.getBigUint64(q + 8, true)),
      name: nm(d.getUint32(q + 16, true), d.getUint32(q + 20, true)), outer: d.getBigUint64(q + 24, true), classIndex: d.getBigUint64(q + 32, true),
      superIndex: d.getBigUint64(q + 40, true), templateIndex: d.getBigUint64(q + 48, true), publicHash: d.getBigUint64(q + 56, true),
      flags: d.getUint32(q + 64, true),
    });
  }
  // export data follows the header at CookedSerialOffset (UE 5.3+: in export order, not export bundle order)
  const exports: ZenExport[] = raw.map(({ cooked, ...e }) => ({ ...e, offset: headerSize + cooked }));
  for (const e of exports) if (e.offset + e.size > u.length) fail(`экспорт ${e.name} за концом пакета`);
  // imported package names: name batch + numbers
  let importedPackages: string[] = [];
  if (importedNamesOff > 0 && importedNamesOff < headerSize) {
    // FName numbers: N > 0 is the suffix _N-1 (cooked "SM_wall_1" is the name "SM_wall" with number 2)
    const b = readNameBatch(u, importedNamesOff);
    importedPackages = b.names.map((n, i) => {
      const q = b.end + i * 4, num = q + 4 <= headerSize ? d.getInt32(q, true) : 0;
      return num > 0 ? `${n}_${num - 1}` : n;
    });
  }
  return { name: nm(nameIdx, nameNum), flags, names, imports, exports, bulk, importedPackages, importedHashes, bytes: u };
}
