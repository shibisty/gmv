// Class schema of an Unreal Engine game: structs (classes and script structs) with their properties in serialization order,
// and enums. Unversioned property serialization (cooked UE5 games) stores only property indices, so reading assets needs
// this schema. It is taken from the game itself (see schema-exe.ts) or from a .usmap file, and kept in a compact form.

export type PropType =
  | { t: 'Byte' | 'Bool' | 'Int' | 'Float' | 'Object' | 'Name' | 'Delegate' | 'Double' | 'Str' | 'Text' | 'Interface'
      | 'MulticastDelegate' | 'WeakObject' | 'LazyObject' | 'SoftObject' | 'UInt64' | 'UInt32' | 'UInt16' | 'Int64'
      | 'Int16' | 'Int8' | 'FieldPath' }
  | { t: 'Enum'; inner: PropType; enum: string }
  | { t: 'Struct'; struct: string }
  | { t: 'Array' | 'Set' | 'Optional'; inner: PropType }
  | { t: 'Map'; key: PropType; value: PropType };

export interface SchemaProp {
  name: string;
  /** Static array size (int32 Foo[4]); takes that many serialization indices. */
  dim: number;
  type: PropType;
}

export interface SchemaStruct {
  name: string;
  super: string | null;
  props: SchemaProp[];
}

export interface SchemaEnum {
  names: string[];
  values: number[];
}

export interface Schema {
  structs: Map<string, SchemaStruct>;
  enums: Map<string, SchemaEnum>;
}

/** Name of an enum value (unversioned properties store the number). */
export const enumName = (e: SchemaEnum | undefined, v: number): string | null => {
  if (!e) return null;
  const i = e.values.indexOf(v);
  return i >= 0 ? e.names[i]! : null;
};

export const typeString = (p: PropType): string => {
  switch (p.t) {
    case 'Enum': return `Enum<${typeString(p.inner)},${p.enum}>`;
    case 'Struct': return `Struct<${p.struct}>`;
    case 'Array': case 'Set': case 'Optional': return `${p.t}<${typeString(p.inner)}>`;
    case 'Map': return `Map<${typeString(p.key)},${typeString(p.value)}>`;
    default: return p.t;
  }
};

/**
 * Properties of a struct with its parents in unversioned serialization order: the struct's own properties first, then
 * its parent's and so on (as TFieldIterator walks them); each entry repeated `dim` times.
 */
export function schemaProps(s: Schema, name: string): SchemaProp[] {
  const chain: SchemaStruct[] = [];
  for (let st = s.structs.get(name); st; st = st.super ? s.structs.get(st.super) : undefined) chain.push(st);
  const out: SchemaProp[] = [];
  for (const st of chain) for (const p of st.props) for (let i = 0; i < p.dim; i++) out.push(p);
  return out;
}
