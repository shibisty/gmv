// Compact binary form of a Schema (for schemas shipped with the package and cached ones), zlib-compressed:
//   "GMVS" u8 version | strings: varint count, each varint length + latin1 bytes
//   enums: varint count, each: name, varint n, n × (name, zigzag varint value)
//   structs: varint count, each: name, super+1 (0 = none), varint nprops, each: name, varint dim, type
//   type: u8 tag (index in TAGS) + Enum: type, name | Struct: name | Array/Set/Optional: type | Map: key, value
// All names are varint indices into the string table.
import { inflateZlib } from '@gmvjs/core/codecs/zlib';
import type { PropType, Schema, SchemaStruct } from './schema';

const TAGS: PropType['t'][] = ['Byte', 'Bool', 'Int', 'Float', 'Object', 'Name', 'Delegate', 'Double', 'Array', 'Struct', 'Str', 'Text',
  'Interface', 'MulticastDelegate', 'WeakObject', 'LazyObject', 'SoftObject', 'UInt64', 'UInt32', 'UInt16', 'Int64', 'Int16', 'Int8',
  'Map', 'Set', 'Enum', 'FieldPath', 'Optional'];
const VERSION = 1;

/** Uncompressed binary form (compress it with zlib for storage). */
export function encodeSchema(s: Schema): Uint8Array {
  const strings: string[] = [], index = new Map<string, number>();
  const str = (x: string) => { let i = index.get(x); if (i === undefined) { i = strings.length; strings.push(x); index.set(x, i); } return i; };
  const body: number[] = [];
  const v = (n: number) => { while (n >= 0x80) { body.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } body.push(n); };
  const z = (n: number) => v(n < 0 ? -2 * n - 1 : 2 * n);
  const type = (t: PropType): void => {
    body.push(TAGS.indexOf(t.t));
    if (t.t === 'Enum') { type(t.inner); v(str(t.enum)); }
    else if (t.t === 'Struct') v(str(t.struct));
    else if (t.t === 'Array' || t.t === 'Set' || t.t === 'Optional') type(t.inner);
    else if (t.t === 'Map') { type(t.key); type(t.value); }
  };
  v(s.enums.size);
  for (const [name, e] of s.enums) { v(str(name)); v(e.names.length); e.names.forEach((n, i) => { v(str(n)); z(e.values[i]!); }); }
  v(s.structs.size);
  for (const st of s.structs.values()) {
    v(str(st.name)); v(st.super === null ? 0 : str(st.super) + 1); v(st.props.length);
    for (const p of st.props) { v(str(p.name)); v(p.dim); type(p.type); }
  }
  const head: number[] = [0x47, 0x4d, 0x56, 0x53, VERSION];
  const hv = (n: number) => { while (n >= 0x80) { head.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } head.push(n); };
  hv(strings.length);
  for (const x of strings) { hv(x.length); for (let i = 0; i < x.length; i++) head.push(x.charCodeAt(i) & 0xff); }
  const out = new Uint8Array(head.length + body.length);
  out.set(head); out.set(body, head.length);
  return out;
}

export function decodeSchema(b: Uint8Array): Schema {
  if (b[0] !== 0x47 || b[1] !== 0x4d || b[2] !== 0x56 || b[3] !== 0x53) throw new Error('схема gmv: неверная сигнатура');
  if (b[4] !== VERSION) throw new Error(`схема gmv: версия ${b[4]}`);
  let p = 5;
  const v = () => { let n = 0, m = 1, c: number; do { c = b[p++]!; n += (c & 0x7f) * m; m *= 128; } while (c & 0x80); return n; };
  const z = () => { const n = v(); return n % 2 ? -(n + 1) / 2 : n / 2; };
  const strings: string[] = new Array(v());
  for (let i = 0; i < strings.length; i++) {
    const n = v();
    let s = '';
    for (let k = 0; k < n; k++) s += String.fromCharCode(b[p + k]!);
    strings[i] = s; p += n;
  }
  const S = () => strings[v()]!;
  const type = (): PropType => {
    const t = TAGS[b[p++]!] ?? (() => { throw new Error('схема gmv: тип'); })();
    if (t === 'Enum') { const inner = type(); return { t, inner, enum: S() }; }
    if (t === 'Struct') return { t, struct: S() };
    if (t === 'Array' || t === 'Set' || t === 'Optional') return { t, inner: type() };
    if (t === 'Map') { const key = type(); return { t, key, value: type() }; }
    return { t } as PropType;
  };
  const enums: Schema['enums'] = new Map();
  for (let i = v(); i > 0; i--) {
    const name = S(), n = v(), names: string[] = [], values: number[] = [];
    for (let k = 0; k < n; k++) { names.push(S()); values.push(z()); }
    enums.set(name, { names, values });
  }
  const structs = new Map<string, SchemaStruct>();
  for (let i = v(); i > 0; i--) {
    const name = S(), sup = v(), n = v();
    const props = [];
    for (let k = 0; k < n; k++) { const pn = S(), dim = v(); props.push({ name: pn, dim, type: type() }); }
    structs.set(name, { name, super: sup ? strings[sup - 1]! : null, props });
  }
  return { structs, enums };
}

/** Decode a zlib-compressed schema (the form shipped with game presets). */
export const loadSchema = async (z: Uint8Array): Promise<Schema> => decodeSchema(await inflateZlib(z));
