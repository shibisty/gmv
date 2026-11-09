// LithTech Jupiter EX game database (F.E.A.R. Online: Game/database/Loki.gamedb, signature "GADB", version 6).
// Model materials are not stored in .mdl but here: a category record (Character/Models, Props, weapons…) holds the .mdl path
// and a list of .mat files, directly or via a reference to a structure record (_Structures/MaterialSets).
// Format: "GADB", u32 version, u32 string block size, u32 categories, u32 records, u32 values, u32 attributes;
// string block (null-terminated, aligned to 4); 8-byte attributes [u32 name hash, u8 type, u8 value count, u16 value index in the record];
// u32 category count and the categories in sequence [u32 name, u32 record count, u32] with their records
// [u32 name, u32 value count, u32 attribute count, u32 first attribute, u32 hash, u32 values × N].
// Attribute type: low 4 bits = 1 integer, 2 number, 3/4 string (offset in the string block), 9 reference (u16 category << 16 | u16 record).

export interface GameDb {
  /** .mdl path (lower case, "/") -> materials by number (empty = no material). */
  modelMaterials: Map<string, string[]>;
  categories: number;
  records: number;
}

/** Attributes with a material list, in descending preference (found in weapon, character and item records). */
const MAT_ATTR_PRIORITY = new Map<number, number>([[0xe9db0857, 0], [0x610e3b97, 1]]);

export function parseGameDb(u: Uint8Array): GameDb {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (u.length < 28 || String.fromCharCode(u[0]!, u[1]!, u[2]!, u[3]!) !== 'GADB') throw new Error('Не база LithTech (нет «GADB»)');
  const bl = dv.getUint32(8, true), ncat = dv.getUint32(12, true), nattr = dv.getUint32(24, true);
  const B = 28, td = new TextDecoder('latin1');
  const strCache = new Map<number, string | null>();
  const str = (o: number): string | null => {
    if (o >= bl || (o > 0 && u[B + o - 1] !== 0) || !u[B + o]) return null;
    let s = strCache.get(o);
    if (s === undefined) { let e = B + o; while (e < B + bl && u[e]) e++; s = td.decode(u.subarray(B + o, e)); strCache.set(o, s); }
    return s;
  };
  const attrAt = B + bl;
  let p = attrAt + nattr * 8;
  if (dv.getUint32(p, true) !== ncat) throw new Error('База LithTech: неожиданная структура (число категорий)');
  p += 4;
  interface Rec { na: number; ast: number; vals: number }
  const cats: Array<{ name: string; recs: Rec[] }> = [];
  let total = 0;
  for (let c = 0; c < ncat; c++) {
    const name = str(dv.getUint32(p, true)) ?? '', nr = dv.getUint32(p + 4, true);
    p += 12;
    const recs: Rec[] = [];
    for (let r = 0; r < nr; r++) {
      const nv = dv.getUint32(p + 4, true), na = dv.getUint32(p + 8, true), ast = dv.getUint32(p + 12, true);
      recs.push({ na, ast, vals: p + 20 });
      p += 20 + nv * 4;
      if (p > u.length) throw new Error('База LithTech обрезана');
    }
    total += nr;
    cats.push({ name, recs });
  }
  const structCat = cats.findIndex((c) => c.name === '_Structures');
  const attrs = (r: Rec) => Array.from({ length: r.na }, (_, i) => {
    const a = attrAt + (r.ast + i) * 8;
    return { hash: dv.getUint32(a, true), type: u[a + 4]! & 15, count: u[a + 5]!, idx: dv.getUint16(a + 6, true) };
  });
  const val = (r: Rec, i: number) => dv.getUint32(r.vals + i * 4, true);

  /** Material lists of a record (and nested structures): [priority, list]. */
  const matLists = (r: Rec, depth: number, out: Array<[number, Array<string | null>]>) => {
    for (const a of attrs(r)) {
      if (a.type === 3 || a.type === 4) {
        const list = Array.from({ length: a.count }, (_, i) => str(val(r, a.idx + i)));
        if (list.some((s) => s && /\.mat$/i.test(s))) out.push([(MAT_ATTR_PRIORITY.get(a.hash) ?? 5) + depth * 10, list]);
      } else if (a.type === 9 && depth < 2 && structCat >= 0) {
        for (let i = 0; i < a.count; i++) {
          const v = val(r, a.idx + i);
          if (v === 0xffffffff || v >>> 16 !== structCat) continue;
          const sr = cats[structCat]!.recs[v & 0xffff];
          if (sr) matLists(sr, depth + 1, out);
        }
      }
    }
  };

  const modelMaterials = new Map<string, string[]>(), rank = new Map<string, number>();
  for (const c of cats) {
    for (const r of c.recs) {
      let models: string[] | null = null;
      for (const a of attrs(r)) {
        if (a.type !== 3 && a.type !== 4) continue;
        for (let i = 0; i < a.count; i++) {
          const s = str(val(r, a.idx + i));
          if (s && /\.mdl$/i.test(s)) (models ??= []).push(s.replace(/\\/g, '/').toLowerCase());
        }
      }
      if (!models) continue;
      const lists: Array<[number, Array<string | null>]> = [];
      matLists(r, 0, lists);
      if (!lists.length) continue;
      lists.sort((a, b) => a[0] - b[0]);
      const [pri, best] = lists[0]!;
      for (const m of models) {
        // the first record with the best priority (weapons also have blood/camouflage variants, those are skipped)
        if ((rank.get(m) ?? 1e9) <= pri) continue;
        rank.set(m, pri);
        modelMaterials.set(m, best.map((s) => s ?? ''));
      }
    }
  }
  return { modelMaterials, categories: ncat, records: total };
}
