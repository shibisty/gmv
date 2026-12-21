// Unversioned property serialization (cooked UE5): a header of fragments (skip / value counts, zero mask) gives the
// indices of serialized properties in the class schema; values follow without tags. Structs with a native
// serializer (vectors, colors, GUIDs…) are stored as raw binary; other structs nest another header.
import { enumName, schemaProps, type PropType, type Schema, type SchemaProp } from './schema';

export class PropsError extends Error {}
const fail = (what: string): never => { throw new PropsError(`свойства UE5: ${what}`); };

/** An object reference: FPackageIndex (>0 export index + 1, <0 import index − 1, 0 null). */
export interface ObjRef { ref: number }
export interface SoftRef { soft: string; sub?: string }
export type Value = null | boolean | number | bigint | string | ObjRef | SoftRef | Value[] | Props | Map<Value, Value> | Uint8Array;
export interface Props { [name: string]: Value }

export class Reader {
  p: number;
  readonly d: DataView;
  constructor(readonly u: Uint8Array, p: number, readonly end: number, readonly names: string[]) {
    this.p = p;
    this.d = new DataView(u.buffer, u.byteOffset, u.byteLength);
  }
  need(n: number): number { if (this.p + n > this.end) fail(`выход за конец объекта (+${n})`); const p = this.p; this.p += n; return p; }
  u8(): number { return this.u[this.need(1)]!; }
  u16(): number { return this.d.getUint16(this.need(2), true); }
  i16(): number { return this.d.getInt16(this.need(2), true); }
  u32(): number { return this.d.getUint32(this.need(4), true); }
  i32(): number { return this.d.getInt32(this.need(4), true); }
  i64(): number { return Number(this.d.getBigInt64(this.need(8), true)); }
  u64(): number { return Number(this.d.getBigUint64(this.need(8), true)); }
  f32(): number { return this.d.getFloat32(this.need(4), true); }
  f64(): number { return this.d.getFloat64(this.need(8), true); }
  bool32(): boolean { const v = this.u32(); if (v > 1) fail(`bool ${v}`); return v === 1; }
  bytes(n: number): Uint8Array { const p = this.need(n); return this.u.subarray(p, p + n); }
  fstring(): string {
    const n = this.i32();
    if (n === 0) return '';
    if (n > 0) {
      if (n > 1 << 20) fail(`длина строки ${n}`);
      const p = this.need(n);
      let s = '';
      for (let i = 0; i < n - 1; i++) s += String.fromCharCode(this.u[p + i]!);
      return s;
    }
    const m = -n;
    if (m > 1 << 20) fail(`длина строки ${n}`);
    const p = this.need(m * 2);
    let s = '';
    for (let i = 0; i < m - 1; i++) s += String.fromCharCode(this.u[p + i * 2]! | (this.u[p + i * 2 + 1]! << 8));
    return s;
  }
  fname(): string {
    const i = this.u32(), n = this.u32();
    const s = this.names[i] ?? fail(`индекс имени ${i}`);
    return n ? `${s}_${n - 1}` : s;
  }
  guid(): string { return Array.from(this.bytes(16), (x) => x.toString(16).padStart(2, '0')).join(''); }
}

type Native = (r: Reader) => Value;
const vec = (n: number, f: 'f32' | 'f64' | 'i32') => (r: Reader): number[] => Array.from({ length: n }, () => r[f]());
const perPlatform = (f: (r: Reader) => Value) => (r: Reader): Props => { const cooked = r.bool32(); const def = f(r); if (!cooked) fail('PerPlatform не cooked'); return { Default: def }; };
const perQuality = (f: (r: Reader) => Value) => (r: Reader): Props => {
  r.bool32(); const def = f(r); const n = r.i32(); const m: Props = {};
  for (let i = 0; i < n; i++) { const k = r.i32(); m[String(k)] = f(r); }
  return { Default: def, PerQuality: m };
};
const box = (v: Native) => (r: Reader): Props => ({ Min: v(r), Max: v(r), IsValid: r.u8() !== 0 });

/** Structs serialized natively (StructOps with a serializer) in cooked UE5 packages. */
export const NATIVE: Record<string, Native> = {
  Vector: vec(3, 'f64'), Vector3d: vec(3, 'f64'), Vector3f: vec(3, 'f32'), Vector2D: vec(2, 'f64'), Vector2f: vec(2, 'f32'),
  Vector4: vec(4, 'f64'), Vector4d: vec(4, 'f64'), Vector4f: vec(4, 'f32'), Rotator: vec(3, 'f64'), Rotator3d: vec(3, 'f64'), Rotator3f: vec(3, 'f32'),
  Quat: vec(4, 'f64'), Quat4d: vec(4, 'f64'), Quat4f: vec(4, 'f32'), Plane: vec(4, 'f64'), Plane4d: vec(4, 'f64'), Plane4f: vec(4, 'f32'),
  Vector_NetQuantize: vec(3, 'f64'), Vector_NetQuantize10: vec(3, 'f64'), Vector_NetQuantize100: vec(3, 'f64'), Vector_NetQuantizeNormal: vec(3, 'f64'),
  IntPoint: vec(2, 'i32'), IntVector: vec(3, 'i32'), IntVector2: vec(2, 'i32'), IntVector4: vec(4, 'i32'), UintVector4: vec(4, 'i32'),
  Box: box(vec(3, 'f64')), Box3d: box(vec(3, 'f64')), Box3f: box(vec(3, 'f32')), Box2D: box(vec(2, 'f64')), Box2f: box(vec(2, 'f32')),
  Color: (r) => { const [b, g, rr, a] = r.bytes(4); return [rr!, g!, b!, a!]; },
  LinearColor: vec(4, 'f32'),
  Guid: (r) => r.guid(),
  DateTime: (r) => r.i64(), Timespan: (r) => r.i64(), FrameNumber: (r) => r.i32(),
  SoftObjectPath: (r) => softPath(r), SoftClassPath: (r) => softPath(r),
  PerPlatformInt: perPlatform((r) => r.i32()), PerPlatformFloat: perPlatform((r) => r.f32()), PerPlatformBool: perPlatform((r) => r.bool32()),
  PerPlatformFrameRate: perPlatform((r) => [r.i32(), r.i32()]),
  PerQualityLevelInt: perQuality((r) => r.i32()), PerQualityLevelFloat: perQuality((r) => r.f32()),
  GameplayTagContainer: (r) => { const n = r.i32(); return Array.from({ length: n }, () => r.fname()); },
  DeprecateSlateVector2D: vec(2, 'f32'),
  NavAgentSelector: (r) => r.u32(),
  SmartName: (r) => r.fname(),
  RichCurveKey: (r) => ({ InterpMode: r.u8(), TangentMode: r.u8(), TangentWeightMode: r.u8(), Time: r.f32(), Value: r.f32(), ArriveTangent: r.f32(), ArriveTangentWeight: r.f32(), LeaveTangent: r.f32(), LeaveTangentWeight: r.f32() }),
  SimpleCurveKey: (r) => ({ Time: r.f32(), Value: r.f32() }),
};

/** Structs with native data after their unversioned properties (game-specific serializers). */
export const STRUCT_TAIL: Record<string, (r: Reader, pr: PropsReader, props: Props) => void> = {
  // S.T.A.L.K.E.R. 2 baked foliage: per HISM a grid of subcomponents (cells of the actor), each holding 0 or more
  // SubcomponentBakedFoliage; their instance transforms are bulk data, one entry per subcomponent in this order
  HISMOrISMBakedFoliage: (r, pr, props) => {
    const n = r.u32();
    if (n > 4096) fail(`подкомпонентов листвы ${n}`);
    props.Subcomponents = Array.from({ length: n }, () => {
      const m = r.i32();
      if (m < 0 || m > 4096) fail(`подкомпонентов листвы ${m}`);
      return Array.from({ length: m }, () => pr.read(r, 'SubcomponentBakedFoliage'));
    });
  },
};

function softPath(r: Reader): SoftRef {
  const pkg = r.fname(), asset = r.fname(), sub = r.fstring();
  const path = pkg === 'None' ? '' : asset === 'None' ? pkg : `${pkg}.${asset}`;
  return sub ? { soft: path, sub } : { soft: path };
}

export class PropsReader {
  constructor(readonly schema: Schema) {}

  /** Read the unversioned properties of an object of class (or struct) `cls`. */
  read(r: Reader, cls: string): Props {
    const props = schemaProps(this.schema, cls);
    if (!this.schema.structs.has(cls)) fail(`нет класса ${cls} в схеме`);
    // header
    const frags: Array<{ skip: number; zeroes: boolean; n: number }> = [];
    let zeroBits = 0;
    for (;;) {
      const v = r.u16();
      const f = { skip: v & 0x7f, zeroes: (v & 0x80) !== 0, n: v >> 9 };
      frags.push(f);
      if (f.zeroes) zeroBits += f.n;
      if (v & 0x100) break;
    }
    let mask: Uint8Array | null = null;
    if (zeroBits > 0) mask = r.bytes(zeroBits <= 8 ? 1 : zeroBits <= 16 ? 2 : Math.ceil(zeroBits / 32) * 4);
    const out: Props = {};
    let idx = 0, bit = 0;
    for (const f of frags) {
      idx += f.skip;
      for (let k = 0; k < f.n; k++, idx++) {
        const prop = props[idx] ?? fail(`индекс свойства ${idx} вне класса ${cls} (${props.length})`);
        let zero = false;
        if (f.zeroes) { zero = ((mask![bit >> 3]! >> (bit & 7)) & 1) === 1; bit++; }
        const v = zero ? this.zero(prop.type) : this.value(r, prop.type);
        this.put(out, prop, props, idx, v);
      }
    }
    return out;
  }

  private put(out: Props, prop: SchemaProp, props: SchemaProp[], idx: number, v: Value): void {
    if (prop.dim === 1) { out[prop.name] = v; return; }
    let first = idx;
    while (first > 0 && props[first - 1] === prop) first--;
    const arr = (out[prop.name] as Value[] | undefined) ?? (out[prop.name] = new Array(prop.dim).fill(null)) as Value[];
    arr[idx - first] = v;
  }

  private zero(t: PropType): Value {
    switch (t.t) {
      case 'Bool': return false;
      case 'Str': return '';
      case 'Name': return 'None';
      case 'Array': case 'Set': return [];
      case 'Map': return new Map();
      case 'Object': case 'Interface': case 'WeakObject': return { ref: 0 };
      case 'Struct': return {};
      case 'Optional': return null;
      case 'Enum': return this.enumValue(t.enum, 0);
      default: return 0;
    }
  }

  private enumValue(e: string, v: number): Value {
    return enumName(this.schema.enums.get(e), v) ?? v;
  }

  value(r: Reader, t: PropType): Value {
    switch (t.t) {
      case 'Bool': return r.u8() !== 0;
      case 'Byte': return r.u8();
      case 'Int8': { const v = r.u8(); return v > 127 ? v - 256 : v; }
      case 'Int16': return r.i16();
      case 'UInt16': return r.u16();
      case 'Int': return r.i32();
      case 'UInt32': return r.u32();
      case 'Int64': return r.i64();
      case 'UInt64': return r.u64();
      case 'Float': return r.f32();
      case 'Double': return r.f64();
      case 'Name': return r.fname();
      case 'Str': return r.fstring();
      case 'Text': return this.text(r);
      case 'Object': case 'Interface': case 'WeakObject': return { ref: r.i32() };
      case 'LazyObject': return r.guid();
      case 'SoftObject': return softPath(r);
      case 'Delegate': return { object: { ref: r.i32() }, func: r.fname() };
      case 'MulticastDelegate': { const n = r.i32(); return Array.from({ length: n }, (): Value => ({ object: { ref: r.i32() }, func: r.fname() })); }
      case 'FieldPath': { const n = r.i32(); const path = Array.from({ length: n }, () => r.fname()); return { path, owner: { ref: r.i32() } }; }
      case 'Enum': {
        const v = t.inner.t === 'Byte' ? r.u8() : (this.value(r, t.inner) as number);
        return this.enumValue(t.enum, v);
      }
      case 'Struct': return this.struct(r, t.struct);
      case 'Array': {
        const n = r.i32();
        if (n < 0 || n > r.end - r.p) fail(`размер массива ${n}`);
        if (t.inner.t === 'Byte') return r.bytes(n).slice();
        const a: Value[] = new Array(n);
        for (let i = 0; i < n; i++) a[i] = this.value(r, t.inner);
        return a;
      }
      case 'Set': {
        const rm = r.i32();
        for (let i = 0; i < rm; i++) this.value(r, t.inner);
        const n = r.i32();
        if (n < 0 || n > r.end - r.p) fail(`размер множества ${n}`);
        return Array.from({ length: n }, () => this.value(r, t.inner));
      }
      case 'Map': {
        const rm = r.i32();
        for (let i = 0; i < rm; i++) this.value(r, t.key);
        const n = r.i32();
        if (n < 0 || n > r.end - r.p) fail(`размер словаря ${n}`);
        const m = new Map<Value, Value>();
        for (let i = 0; i < n; i++) { const k = this.value(r, t.key); m.set(k, this.value(r, t.value)); }
        return m;
      }
      case 'Optional': return r.bool32() ? this.value(r, t.inner) : null;
    }
  }

  struct(r: Reader, name: string): Value {
    const n = NATIVE[name];
    if (n) return n(r);
    const props = this.read(r, name);
    STRUCT_TAIL[name]?.(r, this, props);
    return props;
  }

  private text(r: Reader): Value {
    const flags = r.u32();
    const kind = (r.u8() << 24) >> 24;
    switch (kind) {
      case -1: return r.bool32() ? r.fstring() : '';
      case 0: { const ns = r.fstring(), key = r.fstring(), src = r.fstring(); void ns; void key; void flags; return src; }
      case 11: { const table = r.fname(), key = r.fstring(); return `${table}:${key}`; }
      default: return fail(`FText тип ${kind}`);
    }
  }
}
