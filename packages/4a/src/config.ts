// 4A Engine binary config (Metro 2033): level.bin, *.bin from content/config.
// File: u8 type (5 = "with debug names"), chunk 1 = data, chunk 2 = string table (u32 count, null-terminated strings).
// Data field: u32 name index, u32 type index ("u32", "fp32", "stringz", "pose, matrix"…), value.
// Strings (stringz) are stored as a table index. A type like "particles, str_shared" without a value is an editor hint,
// followed by the same field with its base type. Section: u32 name crc32, u32 size, u8 flags, u32 name index, fields.
// Array: a field of type "array" with a section inside: "count" u32 (−1 = to the end) and element sections.
// The format was worked out from the file itself (it is self-describing); field meanings were checked against the 4A level editor schemas (js/2033/levelbin.js).

export interface CfgNode {
  name: string;
  type: string;
  /** A number, string, array of numbers or, for a section/array, child nodes. */
  value: number | string | number[] | CfgNode[] | null;
}

const BASE: Record<string, number> = {
  u8: 1, s8: 1, bool: 1, bool8: 1, u16: 2, s16: 2, u32: 4, s32: 4, fp32: 4, u64: 8, s64: 8,
  vec2f: 8, vec3f: 12, vec4f: 16, vec2i: 8, vec3i: 12, vec4i: 16, vec4s16: 8, matrix: 64, matrix_43: 48, stringz: 4,
};

export interface MetroConfig {
  strings: string[];
  root: CfgNode[];
}

function decodeStrings(u: Uint8Array): string[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = dv.getUint32(0, true), out: string[] = [];
  const dec = new TextDecoder('windows-1251');
  let p = 4;
  for (let i = 0; i < n && p < u.length; i++) { let e = p; while (e < u.length && u[e]) e++; out.push(dec.decode(u.subarray(p, e))); p = e + 1; }
  return out;
}

export function parseMetroConfig(u: Uint8Array): MetroConfig {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u[0] !== 5 && u[0] !== 4) throw new Error(`Конфиг 4A: тип ${u[0]} не поддерживается`);
  let p = 1, data: [number, number] | null = null, strings: string[] = [];
  while (p + 8 <= u.length) {
    const id = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    if (p + 8 + size > u.length) throw new Error('Конфиг 4A: чанк за концом файла');
    if (id === 1) data = [p + 8, p + 8 + size];
    else if (id === 2) strings = decodeStrings(u.subarray(p + 8, p + 8 + size));
    p += 8 + size;
  }
  if (!data) throw new Error('Конфиг 4A: нет чанка данных');
  const S = strings, str = (i: number) => S[i] ?? `#${i}`;

  const trail: string[] = [];
  const hintBase = new Map<string, string>(), GUESS = ['u16', 'u32', 'u8', 'u64', 'vec3f', 'vec4f'];
  const validAt = (q: number, end: number): boolean => {
    if (q === end) return true;
    if (q + 8 > end) return false;
    const a = dv.getUint32(q, true), b = dv.getUint32(q + 4, true);
    if (a < S.length) return b < S.length;
    return q + 8 + b <= end && (u[q + 8] === 5 || u[q + 8] === 4) && dv.getUint32(q + 9, true) < S.length;
  };
  const fields = (p: number, end: number): CfgNode[] => {
    const out: CfgNode[] = [];
    while (p + 8 <= end) {
      const a = dv.getUint32(p, true), b = dv.getUint32(p + 4, true);
      if (a >= S.length) { // section: name crc32, size
        const s = p + 8;
        const nm = str(dv.getUint32(s + 1, true));
        trail.push(nm);
        out.push({ name: nm, type: 'section', value: fields(s + 5, s + b) });
        trail.pop();
        p = s + b;
        continue;
      }
      p += 8;
      const name = str(a), type = str(b);
      if (type === 'array' && p + 4 <= end && dv.getUint32(p, true) < S.length) { out.push({ name, type: 'array-hint', value: null }); continue; } // "keyless array": count and sections follow within the same section
      if (type === 'array') {
        const size = dv.getUint32(p + 4, true), s = p + 8;
        out.push({ name, type, value: fields(s + 5, s + size) });
        p = s + size;
        continue;
      }
      if (type.endsWith('_array') && BASE[type.slice(0, -6)]) {
        const sz = BASE[type.slice(0, -6)]!, n = dv.getUint32(p, true);
        out.push({ name, type, value: Array.from({ length: n }, (_, i) => readBase(type.slice(0, -6), p + 4 + i * sz) as number) });
        p += 4 + n * sz;
        continue;
      }
      let base = BASE[type] ? type : type.split(',').pop()!.trim();
      if (!BASE[type]) {
        // hint without a value: the same field follows
        if (p + 4 > end || dv.getUint32(p, true) === a) { out.push({ name, type, value: null }); continue; }
        // hint type with a value ("entity_link, uobject_link" = u16): size is inferred from the next field
        if (!BASE[base]) {
          let t = hintBase.get(type);
          if (!t) {
            t = GUESS.find((g) => validAt(p + BASE[g]!, end));
            if (!t) throw new Error(`Конфиг 4A: неизвестный тип «${type}» у поля «${name}» (${trail.join('/')})`);
            hintBase.set(type, t);
          }
          base = t;
        }
      }
      out.push({ name, type, value: readBase(base, p) });
      p += BASE[base]!;
    }
    return out;
  };
  const readBase = (t: string, p: number): number | string | number[] => {
    switch (t) {
      case 'u8': case 'bool': case 'bool8': return dv.getUint8(p);
      case 's8': return dv.getInt8(p);
      case 'u16': return dv.getUint16(p, true);
      case 's16': return dv.getInt16(p, true);
      case 'u32': return dv.getUint32(p, true);
      case 's32': return dv.getInt32(p, true);
      case 'fp32': return dv.getFloat32(p, true);
      case 'u64': case 's64': return Number(dv.getBigUint64(p, true));
      case 'stringz': return str(dv.getUint32(p, true));
      case 'vec4s16': return [0, 1, 2, 3].map((i) => dv.getInt16(p + i * 2, true));
      default: {
        const n = BASE[t]! / 4, int = t.endsWith('i');
        return Array.from({ length: n }, (_, i) => (int ? dv.getInt32(p + i * 4, true) : dv.getFloat32(p + i * 4, true)));
      }
    }
  };
  return { strings, root: fields(data[0], data[1]) };
}

/** First field with the name (and type, if given). Hints (value === null) are skipped. */
export function cfgGet(nodes: CfgNode[], name: string): CfgNode | undefined {
  return nodes.find((n) => n.name === name && n.value !== null);
}
export const cfgStr = (nodes: CfgNode[], name: string): string => { const v = cfgGet(nodes, name)?.value; return typeof v === 'string' ? v : ''; };
export const cfgNum = (nodes: CfgNode[], name: string): number => { const v = cfgGet(nodes, name)?.value; return typeof v === 'number' ? v : 0; };

export interface MetroEntity {
  name: string;
  cls: string;
  staticData: string;
  id: number;
  parent: number;
  /** 4×4 matrix by rows (row vector × M, translation in the last row), as in the file. */
  pose: number[] | null;
  /** Model: "static\…", "dynamic\…" relative to content/meshes, without extension. */
  visual: string;
  fields: CfgNode[];
  /** Last Light / Redux: attachment bone or locator of the parent's model and the offset from it (row-vector 4×4). */
  attBone?: string;
  attOffset?: number[];
}

/** Level objects (level.bin / level.add.bin). */
export function metroEntities(cfg: MetroConfig): MetroEntity[] {
  const arr = cfgGet(cfg.root, 'entities');
  if (!arr || !Array.isArray(arr.value)) return [];
  const out: MetroEntity[] = [];
  for (const e of arr.value as CfgNode[]) {
    if (e.type !== 'section' || !Array.isArray(e.value)) continue;
    const f = e.value as CfgNode[];
    // first matrix is att_offset (offset from the parent), the second (unnamed) is the object pose
    const mats = f.filter((x) => x.type === 'pose, matrix' && Array.isArray(x.value));
    const pose = (mats.find((x) => x.name !== 'att_offset') ?? null)?.value as number[] | null;
    out.push({
      name: cfgStr(f, 'name') || e.name, cls: cfgStr(f, 'class'), staticData: cfgStr(f, 'static_data_key'),
      id: cfgNum(f, 'id'), parent: cfgGet(f, 'parent_id') ? cfgNum(f, 'parent_id') : 0xffff, pose: pose ?? null, visual: cfgStr(f, 'visual'), fields: f,
      attBone: cfgStr(f, 'att_bone_id'), attOffset: (mats.find((x) => x.name === 'att_offset')?.value as number[] | undefined) ?? undefined,
    });
  }
  return out;
}

/**
 * The newer config with names inline (Last Light, Redux: the skeleton in .model chunk 0x18, …).
 * Section: u32 name crc, u32 size (from the flags byte to the end), u8 flags, name\0, fields.
 * Field: name\0 type\0 value; "stringz" is an inline string, "X_array" = u32 count + values,
 * "array" = a section whose "count" field is followed by `count` element sections (rec_0000…).
 */
export function parseMetroInlineConfig(u: Uint8Array, start = 0): CfgNode[] {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), dec = new TextDecoder('windows-1251');
  const cstr = (p: number): [string, number] => { let e = p; while (e < u.length && u[e]) e++; return [dec.decode(u.subarray(p, e)), e + 1]; };
  const base = (t: string, p: number): number | number[] => {
    switch (t) {
      case 'u8': case 'bool': case 'bool8': return u[p]!;
      case 's8': return dv.getInt8(p);
      case 'u16': return dv.getUint16(p, true);
      case 's16': return dv.getInt16(p, true);
      case 'u32': return dv.getUint32(p, true);
      case 's32': return dv.getInt32(p, true);
      case 'fp32': return dv.getFloat32(p, true);
      case 'u64': case 's64': return Number(dv.getBigUint64(p, true));
      default: {
        const n = BASE[t]! / (t.endsWith('i') ? 4 : t.endsWith('s16') ? 2 : 4), arr: number[] = [];
        for (let i = 0; i < n; i++) arr.push(t.endsWith('s16') ? dv.getInt16(p + i * 2, true) : t.endsWith('i') ? dv.getInt32(p + i * 4, true) : dv.getFloat32(p + i * 4, true));
        return arr;
      }
    }
  };
  // a section at p: [crc][size][flags]name\0 fields…; returns the node and the end
  const section = (p: number, depth: number): [CfgNode, number] => {
    if (depth > 64 || p + 9 > u.length) throw new Error('Конфиг 4A: повреждённая секция');
    const size = dv.getUint32(p + 4, true), end = p + 8 + size;
    if (end > u.length) throw new Error('Конфиг 4A: секция за концом данных');
    const [name, q] = cstr(p + 9);
    return [{ name, type: 'section', value: fields(q, end, depth) }, end];
  };
  const fields = (p: number, end: number, depth: number): CfgNode[] => {
    const out: CfgNode[] = [];
    let count = -1;
    while (p < end) {
      if (count === 0) break;
      if (count > 0) { const [n, e] = section(p, depth + 1); out.push(n); p = e; count--; continue; }
      const [name, q] = cstr(p), [type, r] = cstr(q);
      p = r;
      if (type === 'stringz') { const [s, e] = cstr(p); out.push({ name, type, value: s }); p = e; continue; }
      if (type === 'array') { const [n, e] = section(p, depth + 1); out.push({ name, type, value: n.value }); p = e; continue; }
      if (type.endsWith('_array')) {
        const t = type.slice(0, -6), sz = BASE[t];
        if (!sz) throw new Error(`Конфиг 4A: неизвестный тип «${type}» у поля «${name}»`);
        const n = dv.getUint32(p, true), vals: number[] = [];
        for (let i = 0; i < n; i++) { const v = base(t, p + 4 + i * sz); if (Array.isArray(v)) vals.push(...v); else vals.push(v); }
        out.push({ name, type, value: vals });
        p += 4 + n * sz;
        continue;
      }
      const sz = BASE[type];
      if (!sz) throw new Error(`Конфиг 4A: неизвестный тип «${type}» у поля «${name}»`);
      const v = base(type, p);
      out.push({ name, type, value: v });
      p += sz;
      if (name === 'count' && type === 'u32') count = v as number;
    }
    return out;
  };
  const out: CfgNode[] = [];
  for (let p = start; p + 9 <= u.length;) { const [n, e] = section(p, 0); out.push(n); p = e; }
  return out;
}

