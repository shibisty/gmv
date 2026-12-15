// X-Ray 2.0 text configs (settings, .material, export_properties, .skeleton, .options): Lua tables written by the
// engine's lua_config — `name = value,` pairs, nested `{ … }`, strings, numbers, booleans, `float3( … )` and other calls
// (create_reference, create_property_table, modules['…']), `-- comments`.

export type LuaValue = string | number | boolean | null | LuaTable | LuaCall;
export interface LuaTable { [k: string]: LuaValue; }
export interface LuaCall { call: string; args: LuaValue[] }

export const isCall = (v: LuaValue | undefined): v is LuaCall => !!v && typeof v === 'object' && typeof (v as LuaCall).call === 'string' && Array.isArray((v as LuaCall).args);
export const isTable = (v: LuaValue | undefined): v is LuaTable => !!v && typeof v === 'object' && !isCall(v);
export const tbl = (v: LuaValue | undefined): LuaTable | null => (isTable(v) ? v : null);

export function parseLuaConfig(text: string): LuaTable {
  let p = 0;
  const n = text.length;
  const ws = () => {
    for (;;) {
      while (p < n && /\s/.test(text[p]!)) p++;
      if (text.startsWith('--', p)) { while (p < n && text[p] !== '\n') p++; continue; }
      return;
    }
  };
  const fail = (what: string): never => { throw new Error(`Конфиг X-Ray 2: ${what} (позиция ${p})`); };
  const ident = () => { const m = /^[A-Za-z_][\w.]*/.exec(text.slice(p, p + 256)); if (!m) fail('ожидалось имя'); p += m![0].length; return m![0]; };
  const str = () => {
    const q = text[p++]!;
    let s = '';
    while (p < n && text[p] !== q) {
      if (text[p] === '\\' && p + 1 < n) { const c = text[++p]!; s += c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c; p++; continue; }
      s += text[p++];
    }
    if (p >= n) fail('незакрытая строка');
    p++;
    return s;
  };
  const value = (): LuaValue => {
    ws();
    const c = text[p];
    if (c === '{') return table();
    if (c === '"' || c === "'") return str();
    const num = /^-?(?:\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|1\.#INF|1\.#QNAN)/.exec(text.slice(p, p + 64));
    if (num) { p += num[0].length; return num[0].startsWith('1.#') || num[0].startsWith('-1.#') ? NaN : +num[0]; }
    const id = ident();
    if (id === 'true') return true;
    if (id === 'false') return false;
    if (id === 'nil') return null;
    ws();
    if (text[p] === '[') { // modules['x']
      p++; ws(); const k = value(); ws(); if (text[p] !== ']') fail('ожидалась ]'); p++;
      return { call: id + '[]', args: [k] };
    }
    if (text[p] !== '(') return id; // a bare name (this, …)
    p++;
    const args: LuaValue[] = [];
    for (;;) {
      ws();
      if (text[p] === ')') { p++; break; }
      args.push(value()); ws();
      if (text[p] === ',') p++;
      else if (text[p] !== ')') fail('ожидалась ) или ,');
    }
    return { call: id, args };
  };
  const table = (): LuaTable => {
    p++;
    const t: LuaTable = {};
    let idx = 1;
    for (;;) {
      ws();
      if (p >= n) fail('незакрытая таблица');
      if (text[p] === '}') { p++; return t; }
      let key: string | null = null;
      if (text[p] === '[') { p++; const k = value(); ws(); if (text[p] !== ']') fail('ожидалась ]'); p++; ws(); if (text[p] !== '=') fail('ожидалось ='); p++; key = String(k); }
      else {
        const save = p, m = /^[A-Za-z_]\w*\s*=(?!=)/.exec(text.slice(p, p + 300));
        if (m) { key = m[0].replace(/\s*=$/, ''); p += m[0].length; } else p = save;
      }
      const v = value();
      t[key ?? String(idx++)] = v;
      ws();
      if (text[p] === ',' || text[p] === ';') p++;
    }
  };
  const root: LuaTable = {};
  for (;;) {
    ws();
    if (p >= n) return root;
    const key = ident(); ws();
    if (text[p] !== '=') fail('ожидалось =');
    p++;
    root[key] = value();
  }
}

/** A float3( x, y, z ) / float4 value as numbers. */
export const vec = (v: LuaValue | undefined): number[] | null => (isCall(v) && /^float\d$/.test(v.call) ? v.args.map(Number) : null);
