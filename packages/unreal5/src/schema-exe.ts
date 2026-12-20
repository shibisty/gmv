// Class schema straight from a UE5 game's executable (Win64 PE, no packer). UnrealHeaderTool compiles the reflection data
// into the binary as static tables (UECodeGen_Private::F*Params): the engine builds its classes from them at startup,
// and a .usmap file is only a dump of the result. Here the tables are read without running anything:
//  - call sites of ConstructUClass / ConstructUScriptStruct / ConstructUEnum give the parameter tables (`lea rdx, params`);
//    the three functions are recognized by the shape of the tables they receive;
//  - class names come from FClassRegisterCompiledInInfo entries (UTF-16 name + StaticClass function), struct and enum
//    names are in their tables;
//  - property tables: name, gen flags (type), array dim, and the Z_Construct function of the referenced struct or enum.
// Checked on S.T.A.L.K.E.R. 2 (UE 5.1). Other engine versions may lay the tables out differently.
import type { PropType, Schema, SchemaEnum, SchemaProp, SchemaStruct } from './schema';

export class SchemaExeError extends Error {}
const fail = (what: string): never => { throw new SchemaExeError(`схема из exe: ${what}`); };

interface Section { name: string; va: number; vsize: number; raw: number; rsize: number }

class Pe {
  readonly base: number;
  readonly sections: Section[] = [];
  private readonly dv: DataView;
  constructor(readonly b: Uint8Array) {
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (b[0] !== 0x4d || b[1] !== 0x5a) fail('не исполняемый файл Windows');
    const pe = this.u32(0x3c);
    if (this.u32(pe) !== 0x4550) fail('нет заголовка PE');
    if (this.dv.getUint16(pe + 4, true) !== 0x8664) fail('нужен 64-битный exe');
    const n = this.dv.getUint16(pe + 6, true), opt = this.dv.getUint16(pe + 20, true);
    this.base = Number(this.dv.getBigUint64(pe + 24 + 24, true));
    for (let i = 0; i < n; i++) {
      const s = pe + 24 + opt + i * 40;
      let name = '';
      for (let k = 0; k < 8 && b[s + k]; k++) name += String.fromCharCode(b[s + k]!);
      this.sections.push({ name, vsize: this.u32(s + 8), va: this.u32(s + 12), rsize: this.u32(s + 16), raw: this.u32(s + 20) });
    }
  }
  u32(o: number): number { return this.dv.getUint32(o, true); }
  i32(o: number): number { return this.dv.getInt32(o, true); }
  u16(o: number): number { return this.dv.getUint16(o, true); }
  i16(o: number): number { return this.dv.getInt16(o, true); }
  /** A pointer-sized value; virtual addresses of a 64-bit image fit in a double exactly. */
  q(o: number): number { return this.u32(o) + this.u32(o + 4) * 2 ** 32; }
  sec(name: string): Section { return this.sections.find((s) => s.name === name) ?? fail(`нет секции ${name}`); }
  /** File offset of a virtual address, or -1. */
  off(va: number): number {
    const r = va - this.base;
    for (const s of this.sections) if (r >= s.va && r < s.va + Math.min(s.vsize, s.rsize)) return r - s.va + s.raw;
    return -1;
  }
  /** Virtual address of a file offset. */
  va(off: number): number {
    for (const s of this.sections) if (off >= s.raw && off < s.raw + s.rsize) return off - s.raw + s.va + this.base;
    return -1;
  }
  inSec(va: number, s: Section): boolean { const r = va - this.base; return r >= s.va && r < s.va + s.vsize; }
  /** Pointer at `o`, followed to a file offset (or -1). */
  ptr(o: number): number { const v = this.q(o); return v ? this.off(v) : -1; }
  /** Printable ASCII C string at a virtual address, or null. */
  cstr(va: number): string | null {
    const o = this.off(va);
    if (o < 0) return null;
    let s = '';
    for (let k = o; k < o + 512; k++) {
      const c = this.b[k]!;
      if (c === 0) return s || null;
      if (c < 32 || c > 126) return null;
      s += String.fromCharCode(c);
    }
    return null;
  }
  wstr(va: number): string | null {
    const o = this.off(va);
    if (o < 0) return null;
    let s = '';
    for (let k = o; k < o + 512; k += 2) {
      const c = this.b[k]! | (this.b[k + 1]! << 8);
      if (c === 0) return s || null;
      if (c < 32 || c > 126) return null;
      s += String.fromCharCode(c);
    }
    return null;
  }
}

const ID = /^[A-Za-z_][A-Za-z0-9_]*$/;

// EPropertyGenFlags (UE 5.1…5.4), low 6 bits; 0x40 = ObjectPtr
const GEN: Record<number, PropType['t']> = {
  0x00: 'Byte', 0x01: 'Int8', 0x02: 'Int16', 0x03: 'Int', 0x04: 'Int64', 0x05: 'UInt16', 0x06: 'UInt32', 0x07: 'UInt64',
  0x08: 'Int', 0x09: 'UInt32', 0x0a: 'Float', 0x0b: 'Double', 0x0c: 'Bool', 0x0d: 'SoftObject', 0x0e: 'WeakObject',
  0x0f: 'LazyObject', 0x10: 'SoftObject', 0x11: 'Object', 0x12: 'Object', 0x13: 'Interface', 0x14: 'Name', 0x15: 'Str',
  0x16: 'Array', 0x17: 'Map', 0x18: 'Set', 0x19: 'Struct', 0x1a: 'Delegate', 0x1b: 'MulticastDelegate',
  0x1c: 'MulticastDelegate', 0x1d: 'Text', 0x1e: 'Enum', 0x1f: 'FieldPath', 0x20: 'Double', 0x21: 'Optional',
};

/** Read the schema from the bytes of a UE5 game executable (the *-Win64-Shipping.exe). */
export function schemaFromExe(exe: Uint8Array): Schema {
  const pe = new Pe(exe);
  const text = pe.sec('.text'), rdata = pe.sec('.rdata');
  const b = exe;

  // 1. all `call/jmp rel32` in .text, grouped by target, with the `lea rdx, [rip+X]` just before them
  const callers = new Map<number, number[]>();
  const tEnd = text.raw + Math.min(text.rsize, text.vsize) - 5;
  for (let i = text.raw + 16; i < tEnd; i++) {
    const op = b[i];
    if (op !== 0xe8 && op !== 0xe9) continue;
    // lea rdx, [rip+disp32] within the 16 bytes before the call
    let lea = -1;
    for (let j = i - 7; j >= i - 16; j--) if (b[j] === 0x48 && b[j + 1] === 0x8d && b[j + 2] === 0x15) { lea = j; break; }
    if (lea < 0) continue;
    const target = pe.va(i) + 5 + pe.i32(i + 1);
    const params = pe.va(lea) + 7 + pe.i32(lea + 3);
    if (!pe.inSec(params, rdata) && !pe.inSec(params, pe.sec('.data'))) continue;
    let list = callers.get(target);
    if (!list) callers.set(target, (list = []));
    list.push(params);
  }

  // 2. recognize the three construct functions by the tables they get
  const isText = (va: number) => pe.inSec(va, text);
  const looksStruct = (p: number) => { const o = pe.off(p); return o >= 0 && isText(pe.q(o)) && ID.test(pe.cstr(pe.q(o + 24)) ?? '') && pe.q(o + 32) !== 0 || (o >= 0 && pe.u16(o + 40) === 0 && ID.test(pe.cstr(pe.q(o + 24)) ?? '')); };
  const looksEnum = (p: number) => { const o = pe.off(p); return o >= 0 && ID.test(pe.cstr(pe.q(o + 16)) ?? '') && (pe.cstr(pe.q(o + 24)) ?? '').length > 0 && pe.i16(o + 44) > 0 && pe.i16(o + 44) < 0x4000; };
  // classes: the first field is the StaticClass function named by a registration entry
  const staticClassName = new Map<number, string>();
  for (let o = rdata.raw; o < rdata.raw + rdata.rsize - 32; o += 8) {
    const outer = pe.q(o), inner = pe.q(o + 8);
    if (!isText(outer) || !isText(inner)) continue;
    const w = pe.wstr(pe.q(o + 16));
    if (w && ID.test(w)) staticClassName.set(inner, w);
  }
  const looksClass = (p: number) => { const o = pe.off(p); return o >= 0 && staticClassName.has(pe.q(o)); };
  const pick = (test: (p: number) => boolean, exclude: Set<number>) => {
    let best = 0, bestN = 0;
    for (const [t, list] of callers) {
      if (exclude.has(t) || list.length < 20) continue;
      let n = 0;
      for (const p of list.slice(0, 50)) if (test(p)) n++;
      const score = n / Math.min(50, list.length);
      if (score > 0.9 && list.length > bestN) { best = t; bestN = list.length; }
    }
    return best;
  };
  const enumFn = pick(looksEnum, new Set());
  const structFn = pick(looksStruct, new Set([enumFn]));
  const classFn = pick(looksClass, new Set([enumFn, structFn]));
  if (!enumFn || !structFn || !classFn) fail('не найдены таблицы рефлексии (другая версия движка?)');
  const uniq = (t: number) => [...new Set(callers.get(t)!)];

  // 3. Z_Construct function -> table: each call site sits in its Z_Construct function; map by the table, then link
  // functions to tables through the lea in the first bytes of the function (functions referenced by property tables)
  const tableOfFn = new Map<number, number>();
  const fnOf = (va: number): number => {
    if (tableOfFn.has(va)) return tableOfFn.get(va)!;
    let o = pe.off(va), t = 0;
    // follow a jmp thunk
    if (o >= 0 && b[o] === 0xe9) { va = pe.va(o) + 5 + pe.i32(o + 1); o = pe.off(va); }
    for (let k = 0; o >= 0 && k < 64; k++) {
      if (b[o + k] === 0x48 && b[o + k + 1] === 0x8d && b[o + k + 2] === 0x15) { t = pe.va(o + k) + 7 + pe.i32(o + k + 3); break; }
    }
    tableOfFn.set(va, t);
    return t;
  };

  // 4. names: structs and enums in their tables; classes through registration entries (StaticClass fn -> UTF-16 name)
  const enums = new Map<string, SchemaEnum>();
  const enumName = new Map<number, string>(); // table -> name
  for (const p of uniq(enumFn)) {
    const o = pe.off(p), name = pe.cstr(pe.q(o + 16));
    if (!name) continue;
    const n = pe.i16(o + 44), e = pe.ptr(o + 32);
    const names: string[] = [], values: number[] = [];
    for (let k = 0; k < n && e >= 0; k++) {
      const full = pe.cstr(pe.q(e + k * 16)) ?? '';
      names.push(full.includes('::') ? full.slice(full.lastIndexOf('::') + 2) : full);
      values.push(pe.u32(e + k * 16 + 8) + pe.i32(e + k * 16 + 12) * 2 ** 32);
    }
    enumName.set(p, name);
    enums.set(name, { names, values });
  }
  const structName = new Map<number, string>();
  for (const p of uniq(structFn)) { const n = pe.cstr(pe.q(pe.off(p) + 24)); if (n) structName.set(p, n); }
  const className = new Map<number, string>();
  for (const p of uniq(classFn)) {
    const n = staticClassName.get(pe.q(pe.off(p)));
    if (n) className.set(p, n.slice(1)); // UObject -> Object, AActor -> Actor
  }

  // 5. properties
  const nameOfFn = (fn: number, kind: Map<number, string>): string | null => (fn ? kind.get(fnOf(fn)) ?? null : null);
  const readProps = (arr: number, count: number): SchemaProp[] => {
    const a = pe.off(arr);
    const recs: number[] = [];
    for (let k = 0; k < count; k++) recs.push(pe.ptr(a + k * 8));
    // tables are read backwards, as the engine does: containers take the preceding entries as inner/key/value
    let i = recs.length - 1;
    const one = (): PropType => {
      const r = recs[i--]!;
      const gen = b[r + 24]! & 0x3f;
      const t = GEN[gen] ?? fail(`тип свойства ${gen}`);
      const extra = pe.q(r + 56);
      switch (t) {
        case 'Byte': { const en = nameOfFn(extra, enumName); return en ? { t: 'Enum', inner: { t: 'Byte' }, enum: en } : { t: 'Byte' }; }
        case 'Enum': { const en = nameOfFn(extra, enumName) ?? ''; const inner = one(); return { t: 'Enum', inner, enum: en }; }
        case 'Struct': return { t: 'Struct', struct: nameOfFn(extra, structName) ?? fail(`структура свойства ${pe.cstr(pe.q(r))}`) };
        case 'Array': case 'Set': case 'Optional': return { t, inner: one() };
        case 'Map': { const key = one(); const value = one(); return { t: 'Map', key, value }; }
        default: return { t } as PropType;
      }
    };
    const out: SchemaProp[] = [];
    while (i >= 0) {
      const r = recs[i]!;
      const name = pe.cstr(pe.q(r)) ?? fail('имя свойства');
      const dim = pe.u16(r + 48) || 1;
      out.unshift({ name, dim, type: one() });
    }
    return out;
  };

  const structs = new Map<string, SchemaStruct>();
  for (const [p, name] of structName) {
    const o = pe.off(p);
    const sup = nameOfFn(pe.q(o + 8), structName);
    structs.set(name, { name, super: sup, props: readProps(pe.q(o + 32), pe.u16(o + 40)) });
  }
  for (const [p, name] of className) {
    const o = pe.off(p);
    const bits = pe.u32(o + 56);
    const nDeps = bits & 0xf, nProps = (bits >>> 15) & 0x7ff;
    const deps = pe.off(pe.q(o + 24));
    let sup: string | null = null;
    for (let k = 0; k < nDeps && deps >= 0 && !sup; k++) sup = nameOfFn(pe.q(deps + k * 8), className);
    // parents built into CoreUObject have no tables: interfaces derive from Interface, the rest is treated as Object
    if (!sup && name !== 'Object') sup = pe.u32(o + 60) & 0x4000 ? 'Interface' : 'Object';
    structs.set(name, { name, super: sup, props: nProps ? readProps(pe.q(o + 40), nProps) : [] });
  }
  for (const [name, sup] of INTRINSIC) if (!structs.has(name)) structs.set(name, { name, super: sup, props: [] });
  return { structs, enums };
}

/** CoreUObject classes without reflection tables (no properties). */
const INTRINSIC: Array<[string, string | null]> = [
  ['Object', null], ['Interface', 'Object'], ['Package', 'Object'], ['Field', 'Object'], ['Struct', 'Field'], ['Class', 'Struct'],
  ['ScriptStruct', 'Struct'], ['Function', 'Struct'], ['Enum', 'Field'],
];
