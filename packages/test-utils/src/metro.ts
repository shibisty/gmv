// 4A synthetics (Metro 2033): a level-3 QuickLZ packer (literals + short matches), a .vfi + .vfs index, a level.
import { Bin } from './bin';

/** QuickLZ level 3: matches of length 3 with offset 1..63 (a 1-byte code), the rest as literals. */
export function quicklzCompress(data: Uint8Array): Uint8Array {
  const items: Array<{ m: boolean; bytes: number[] }> = [], last = data.length - 11;
  for (let i = 0; i < data.length;) {
    let off = 0;
    if (i < last) for (let o = 1; o < 64 && o <= i; o++) if (data[i - o] === data[i] && data[i - o + 1] === data[i + 1] && data[i - o + 2] === data[i + 2]) { off = o; break; }
    if (off) { items.push({ m: true, bytes: [off << 2] }); i += 3; } else items.push({ m: false, bytes: [data[i++]!] });
  }
  const body: number[] = [];
  for (let k = 0; k < items.length; k += 31) {
    const group = items.slice(k, k + 31);
    let cw = 0x80000000;
    group.forEach((it, b) => { if (it.m) cw |= 1 << b; });
    body.push(cw & 0xff, (cw >>> 8) & 0xff, (cw >>> 16) & 0xff, cw >>> 24);
    for (const it of group) body.push(...it.bytes);
  }
  const out = new Bin().u8(0x7f).u32(9 + body.length).u32(data.length).bytes(body);
  return out.toU8();
}

/** .vfi index (archive name data.vfs0) and the data file: files maps a path (with "content\\") -> contents; compressed ones use QuickLZ. */
export function makeVfi(files: Array<{ path: string; data: Uint8Array; compress?: boolean }>): { vfi: Uint8Array; vfs: Uint8Array } {
  const vfs = new Bin(), recs = new Bin();
  vfs.u32(0).u32(0); // as in the game: data from byte 8
  files.forEach((f, i) => {
    const stored = f.compress ? quicklzCompress(f.data) : f.data, key = 0x5a + i, off = vfs.pos;
    vfs.bytes(stored);
    recs.u8(key).u8(1).u8(2).u8(3).u32(off).u32(f.data.length).u32(stored.length).u32(f.path.length + 1);
    for (let k = 0; k < f.path.length; k++) recs.u8(f.path.charCodeAt(k) ^ key);
    recs.u8(0);
  });
  const name = new Bin().cstr('data.vfs0').u32(vfs.pos), arc = new Bin();
  arc.u32(0).u32(name.length).bytes(name.toU8()).u32(1).u32(recs.length).bytes(recs.toU8()).u32(2).u32(4).u32(0);
  const vfi = new Bin().u32(0xffffffff).u32(20).u32(0).zeros(16).u32(0).u32(arc.length).bytes(arc.toU8());
  return { vfi: vfi.toU8(), vfs: vfs.toU8() };
}

/** 4A level: a 2×2 square in the XZ plane (normal +Y) with one texture. */
export function makeMetroLevel(): { level: Uint8Array; geom: Uint8Array } {
  const chunk = (b: Bin, id: number, body: Bin) => { b.u32(id).u32(body.length).bytes(body.toU8()); };
  const level = new Bin();
  chunk(level, 1, new Bin().u32(16));
  chunk(level, 2, new Bin().u16(1).cstr('geometry\\default').cstr('concrete\\floor_01').cstr('materials\\concrete').u32(0));
  const vis = new Bin(), v0 = new Bin();
  chunk(v0, 0x15, new Bin().u32(3).u32(0).u32(4).u32(0).u32(6));
  chunk(v0, 1, new Bin().u16(7).u16(0).zeros(60));
  chunk(vis, 0, v0);
  chunk(level, 3, vis);
  const vb = new Bin();
  // (b − a) × (c − a) = +Y for windings 0,2,1 / 0,3,2 in a left-handed system
  for (const [x, z, u, v] of [[0, 0, 0, 0], [2, 0, 2048, 0], [2, 2, 2048, 2048], [0, 2, 0, 2048]]) vb.f32s(x!, 0, z!).u8(127).u8(255).u8(127).u8(0).u32(0).u32(0).i16(u!).i16(v!).u32(0);
  const geom = new Bin();
  chunk(geom, 1, new Bin().u32(16));
  chunk(geom, 9, vb);
  chunk(geom, 10, new Bin().u16(0).u16(2).u16(1).u16(0).u16(3).u16(2));
  return { level: level.toU8(), geom: geom.toU8() };
}

const chunkOf = (b: Bin, id: number, body: Bin | Uint8Array) => { const u = body instanceof Bin ? body.toU8() : body; b.u32(id).u32(u.length).bytes(u); return b; };

/** 4A binary config field: [name, type, value]; a section/array value holds nested fields. */
export type CfgSpec = [string, string, unknown];

/** 4A binary config (type 5): data + string table. Array: count and rec_NNNN sections. */
export function makeMetroConfig(fields: CfgSpec[]): Uint8Array {
  const strings: string[] = [], idx = (s: string) => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const crc = (s: string) => { let c = ~0; for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i); for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  // names go into the table in advance so that section crcs (large numbers) do not collide with indices
  const section = (name: string, list: CfgSpec[]): Bin => { const b = new Bin().u8(5).u32(idx(name)); writeFields(b, list); return b; };
  const writeFields = (b: Bin, list: CfgSpec[]) => {
    for (const [name, type, v] of list) {
      if (type === 'section') { const s = section(name, v as CfgSpec[]); b.u32(Math.max(crc(name), 0x10000)).u32(s.length).bytes(s.toU8()); continue; }
      b.u32(idx(name)).u32(idx(type));
      if (type === 'array') { const s = section(name, v as CfgSpec[]); b.u32(Math.max(crc(name), 0x10000)).u32(s.length).bytes(s.toU8()); continue; }
      const base = type.split(',').pop()!.trim();
      if (v === null) continue; // hint
      if (base === 'stringz') b.u32(idx(v as string));
      else if (base === 'u8' || base === 'bool' || base === 'bool8') b.u8(v as number);
      else if (base === 'u16' || base === 'uobject_link') b.u16(v as number);
      else if (base === 'u32') b.u32(v as number);
      else if (base === 'fp32') b.f32(v as number);
      else if (base === 'matrix' || base === 'vec3f') b.f32s(...(v as number[]));
      else throw new Error('makeMetroConfig: тип ' + type);
    }
  };
  const data = new Bin(); writeFields(data, fields);
  const st = new Bin().u32(strings.length); for (const s of strings) st.cstr(s);
  const out = new Bin().u8(5); chunkOf(out, 1, data); chunkOf(out, 2, st);
  return out.toU8();
}

/** level.bin: "levl", size, QuickLZ. */
export const packLevelBin = (cfg: Uint8Array) => new Bin().ascii('levl').u32(cfg.length).bytes(quicklzCompress(cfg)).toU8();

export const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** level.bin object with a model and a pose (matrix by rows, translation in the last row). */
export function metroEntity(name: string, cls: string, visual: string, pose: number[], parent = 0xffff): CfgSpec {
  return [name, 'section', [
    ['version', 'u16', 16], ['class', 'stringz', cls], ['static_data_key', 'stringz', ''], ['id', 'u16', 1], ['parent_id', 'u16', parent],
    ['att_bone_id', 'locator_str', null], ['att_bone_id', 'stringz', ''], ['att_offset', 'pose, matrix', IDENT],
    ['oflags', 'bool8', 0], ['', 'pose, matrix', pose], ['name', 'name', null], ['name', 'stringz', name],
    ['visual', 'ref_model', null], ['visual', 'stringz', visual], ['backlight_ref', 'entity_link, uobject_link', 0xffff], ['dao_val', 'fp32', 1],
  ]];
}

/** Static .model: one mesh, a triangle in the XY plane. */
export function makeStaticModel(texture = 'props\\box', opt: { surfaces?: string[]; presets?: Array<{ name: string; overrides: string[][] }> } = {}): Uint8Array {
  const vb = new Bin().u32(2).u32(3);
  for (const [x, y, u, v] of [[0, 0, 0, 0], [1, 0, 1, 0], [0, 1, 0, 1]]) vb.f32s(x!, y!, 0).u8(127).u8(127).u8(0).u8(0).u32(0).u32(0).f32s(u!, v!);
  const meshes = new Bin();
  // Last Light / Redux: a 4th string is the surface name (presets change texture and shader by it), "collision_part_N" — collision
  for (const [i, surface] of (opt.surfaces ?? [null]).entries()) {
    const mesh = new Bin();
    chunkOf(mesh, 1, new Bin().u16(7).u16(0xffff).zeros(60));
    const tx = new Bin().cstr(texture).cstr('geometry\\default').cstr('materials\\wood');
    if (surface !== null) tx.cstr(surface).u8(2).u8(4).u8(0);
    chunkOf(mesh, 2, tx);
    chunkOf(mesh, 3, vb);
    chunkOf(mesh, 4, new Bin().u32(3).u16(0).u16(1).u16(2));
    chunkOf(meshes, i, mesh);
  }
  const out = chunkOf(new Bin(), 9, meshes);
  if (opt.presets) {
    const pb = new Bin().u16(opt.presets.length);
    for (const p of opt.presets) { pb.cstr(p.name).cstr('').cstr('').u16(p.overrides.length); for (const o of p.overrides) for (const x of o) pb.cstr(x); }
    chunkOf(out, 0x20, pb);
  }
  return out.toU8();
}

/** Skinned model: .model (skeleton + mesh name), .mesh (two bone vertices), .skeleton (a root and a child). */
export function makeSkinnedModel(): { model: Uint8Array; mesh: Uint8Array; skeleton: Uint8Array } {
  const model = new Bin();
  chunkOf(model, 1, new Bin().u16(8).u16(3).zeros(60));
  chunkOf(model, 0x14, new Bin().cstr('dynamic\\test\\rig'));
  chunkOf(model, 0x10, new Bin().u32(2).cstr('dynamic\\test\\body').cstr(''));
  // bones in the file are alphabetical: "a_child" (parent "root") before "root"
  const sk = new Bin().u32(0x1234).u16(2);
  sk.cstr('a_child').cstr('root').f32s(0, Math.PI / 2, 0).f32s(1, 0, 0).u16(0);
  sk.cstr('root').cstr('').f32s(0, 0, 0).f32s(0, 1, 0).u16(0);
  const skeleton = chunkOf(chunkOf(chunkOf(new Bin(), 1, new Bin().u32(1)), 0x0d, sk), 0x13, new Bin().cstr('test\\rig')).toU8();
  // the mesh bone table: [1 (root), 0 (a_child)]; the vertex holds number × 3
  const vb = new Bin().u8(2).u8(1).u8(0).zeros(2 * 60).u32(3);
  for (const [x, y, z, b] of [[0, 2720, 0, 0], [2720, 2720, 0, 3], [0, 5440, 0, 0]]) vb.i16(x!).i16(y!).i16(z!).i16(1).u8(127).u8(255).u8(127).u8(0).u32(0).u32(0).u8(b!).u8(0).u8(0).u8(0).u8(255).u8(0).u8(0).u8(0).i16(1024).i16(2048);
  const m = new Bin();
  chunkOf(m, 1, new Bin().u16(7).u16(5).zeros(60));
  chunkOf(m, 2, new Bin().cstr('act\\body').cstr('geometry\\skin').cstr('materials\\flesh'));
  chunkOf(m, 5, vb);
  chunkOf(m, 4, new Bin().u32(3).u16(0).u16(1).u16(2));
  const mesh = chunkOf(new Bin(), 9, chunkOf(new Bin(), 0, m)).toU8();
  return { model: model.toU8(), mesh, skeleton };
}

/**
 * 4A .motion: bones (numbers in the skeleton file); each has a keyed rotation (quaternions [x,y,z,w]) or a single one,
 * a keyed position (with scale/offset) or a constant one.
 */
export function makeMotion(crc: number, nBones: number, keys: number, tracks: Array<{ bone: number; rot: number[][]; pos: number[][]; small3?: boolean }>): Uint8Array {
  const h = new Bin().u32(8).u32(crc).u16(nBones), mask = new Uint8Array(16);
  for (const t of tracks) mask[t.bone >> 3]! |= 1 << (t.bone & 7);
  h.bytes(mask);
  const info = new Bin().u16(0).f32(1).f32(3).f32(3).u32(keys).u16(0).u16(keys - 1).zeros(32);
  const d = new Bin();
  for (const t of [...tracks].sort((a, b) => a.bone - b.bone)) {
    const animRot = t.rot.length > 1, animPos = t.pos.length > 1;
    d.u8((animPos ? 1 : 0) | (animRot ? 2 : 0) | 4 | (t.small3 ? 0x20 : 0)).u32(0x11223344).u32(0x55667788);
    for (const q of t.rot) {
      if (t.small3) {
        // "smallest three": the largest component is dropped, its index is in the low bits of the first two numbers
        const idx = [0, 1, 2, 3].reduce((m, k) => (Math.abs(q[k]!) > Math.abs(q[m]!) ? k : m), 0), sg = q[idx]! < 0 ? -1 : 1;
        const rest = q.filter((_, k) => k !== idx).map((v) => Math.round((v * sg) / Math.SQRT1_2 * 32767));
        rest[0] = (rest[0]! & ~1) | (idx >> 1); rest[1] = (rest[1]! & ~1) | (idx & 1);
        d.i16(rest[0]!).i16(rest[1]!).i16(rest[2]!);
        continue;
      }
      const s = q[3]! < 0 ? -1 : 1; d.i16(Math.round(q[0]! * s * 32767)).i16(Math.round(q[1]! * s * 32767)).i16(Math.round(q[2]! * s * 32767));
    }
    if (animPos) {
      d.u32(0).u32(0);
      const lo = [0, 1, 2].map((a) => Math.min(...t.pos.map((p) => p[a]!))), hi = [0, 1, 2].map((a) => Math.max(...t.pos.map((p) => p[a]!)));
      const off = lo.map((l, a) => (l + hi[a]!) / 2), sc = lo.map((l, a) => (hi[a]! - l) / 2 / 32767 || 1e-9);
      for (const p of t.pos) for (let a = 0; a < 3; a++) d.i16(Math.round((p[a]! - off[a]!) / sc[a]!));
      d.f32s(...sc).f32s(...off);
    } else d.f32s(...t.pos[0]!);
  }
  const out = new Bin();
  for (const [id, b] of [[0, h], [1, info], [2, d]] as const) out.u32(id).u32(b.length).bytes(b.toU8());
  return out.toU8();
}

// ---------- Last Light / Redux ----------

type VfxFileSpec = { path: string; data: Uint8Array; pkg?: number; compress?: 'quicklz' | 'lz4' };

/**
 * .vfx index + packages (Last Light: folder flag 0x10, QuickLZ; Redux: flag 0x08, level lists per package, LZ4 blocks).
 * Paths are "content\\dir\\…\\name"; folders become the tree of entries (entry 0 = the root "").
 */
export function makeVfx(files: VfxFileSpec[], redux: boolean, packages = ['content.vfs0']): { vfx: Uint8Array; vfs: Uint8Array[] } {
  const data = packages.map(() => new Bin());
  type Node = { name: string; dir: boolean; children: Node[]; file?: VfxFileSpec & { off: number; packed: number } };
  const root: Node = { name: '', dir: true, children: [] };
  for (const f of files) {
    const parts = f.path.split('\\');
    let cur = root;
    for (const d of parts.slice(0, -1)) {
      let n = cur.children.find((c) => c.dir && c.name === d);
      if (!n) { n = { name: d, dir: true, children: [] }; cur.children.push(n); }
      cur = n;
    }
    const pk = f.pkg ?? 0, body = f.compress === 'quicklz' ? quicklzCompress(f.data) : f.compress === 'lz4' ? lz4Linked(f.data) : f.data;
    const off = data[pk]!.length;
    data[pk]!.bytes(body);
    cur.children.push({ name: parts[parts.length - 1]!, dir: false, children: [], file: { ...f, off, packed: body.length } });
  }
  // breadth-first: children of a folder are consecutive
  const order: Node[] = [root], first = new Map<Node, number>();
  for (let i = 0; i < order.length; i++) { const n = order[i]!; if (n.dir) { first.set(n, order.length); order.push(...n.children); } }
  const b = new Bin().u32(1).u32(1).zeros(16).u32(packages.length).u32(order.length).u32(0);
  packages.forEach((p, i) => { b.cstr(p); if (redux) b.u32(1).cstr('2033\\l01_test'); b.u32(data[i]!.length); });
  const key = 0x5a;
  for (const n of order) {
    if (n.dir) b.u16(redux ? 0x08 : 0x10).u16(n.children.length).u32(first.get(n)!);
    else b.u16(0).u16(n.file!.pkg ?? 0).u32(n.file!.off).u32(n.file!.data.length).u32(n.file!.packed);
    b.u8(n.name.length + 1).u8(key);
    for (let k = 0; k < n.name.length; k++) b.u8(n.name.charCodeAt(k) ^ key);
    b.u8(0);
  }
  return { vfx: b.toU8(), vfs: data.map((d) => d.toU8()) };
}

/** Redux LZ4: the first half as literals, the second block a single match into the first block (linked blocks). */
export function lz4Linked(data: Uint8Array): Uint8Array {
  const half = data.length >> 1, out = new Bin(), lit = (u: Uint8Array) => {
    const blk = new Bin(), n = u.length;
    blk.u8(Math.min(n, 15) << 4);
    if (n >= 15) { let r = n - 15; while (r >= 255) { blk.u8(255); r -= 255; } blk.u8(r); }
    blk.bytes(u);
    return blk.toU8();
  };
  const b1 = lit(data.subarray(0, half));
  out.u32(8 + b1.length).u32(half).bytes(b1);
  // second block: if it repeats the first half, one match (offset = half); otherwise literals
  const rest = data.subarray(half), same = rest.length >= 4 && rest.every((v, i) => v === data[i % half]);
  if (same) {
    const ml = rest.length - 4, blk = new Bin().u8(Math.min(ml, 15)).u16(half);
    if (ml >= 15) { let r = ml - 15; while (r >= 255) { blk.u8(255); r -= 255; } blk.u8(r); }
    const u = blk.toU8();
    out.u32(8 + u.length).u32(rest.length).bytes(u);
  } else { const u = lit(rest); out.u32(8 + u.length).u32(rest.length).bytes(u); }
  return out.toU8();
}

/** Inline config section: [crc][size][flags 3]name\0 + fields (name\0 type\0 value). */
export function inlineSection(name: string, body: Bin | Uint8Array): Bin {
  const u = body instanceof Bin ? body.toU8() : body, inner = new Bin().u8(3).cstr(name).bytes(u).toU8();
  return new Bin().u32(0x1234).u32(inner.length).bytes(inner);
}

/** A Last Light / Redux skinned .model: header v21, embedded skeleton (0x18: root + child with quaternions), LOD 0 in 0x0f. */
export function makeLastLightModel(): Uint8Array {
  const rec = (i: number, name: string, parent: string, q: number[], t: number[]) => inlineSection(`rec_${String(i).padStart(4, '0')}`,
    new Bin().cstr('name').cstr('stringz').cstr(name).cstr('parent').cstr('stringz').cstr(parent).cstr('q').cstr('vec4f').f32s(...q).cstr('t').cstr('vec3f').f32s(...t).cstr('bp').cstr('u16').u16(0));
  const s = Math.SQRT1_2;
  // the child is turned 90° about Y; the file keeps the conjugate quaternion
  const bones = new Bin().cstr('count').cstr('u32').u32(2).bytes(rec(0, 'root', '', [0, 0, 0, 1], [0, 1, 0]).toU8()).bytes(rec(1, 'child', 'root', [0, -s, 0, s], [1, 0, 0]).toU8());
  const skel = inlineSection('skeleton', new Bin().cstr('ver').cstr('u32').u32(5).cstr('crc').cstr('u32').u32(0xabcd).cstr('motions').cstr('stringz').cstr('test\\rig')
    .cstr('bones').cstr('array').bytes(inlineSection('bones', bones).toU8()));
  // mesh: 2 bones in the table (root, child), 3 vertices bound to the child
  const vb = new Bin().u8(2).u8(0).u8(1).zeros(2 * 60).u32(3);
  for (const [x, y, z] of [[0, 2720, 0], [2720, 2720, 0], [0, 5440, 0]]) vb.i16(x!).i16(y!).i16(z!).i16(1).u8(127).u8(255).u8(127).u8(0).u32(0).u32(0).u8(3).u8(0).u8(0).u8(0).u8(255).u8(0).u8(0).u8(0).i16(1024).i16(2048);
  const m = new Bin();
  chunkOf(m, 1, new Bin().u16(0x515).u16(0xffff).zeros(60));
  chunkOf(m, 2, new Bin().cstr('wpn34\\wpn34_ak').cstr('geometry\\weapon').cstr('default'));
  chunkOf(m, 5, vb);
  chunkOf(m, 4, new Bin().u32(1).u16(0).u16(1).u16(2));
  const lodModel = chunkOf(chunkOf(new Bin(), 1, new Bin().u16(0x415).u16(0xffff).zeros(60)), 9, chunkOf(new Bin(), 0, m));
  const lods = chunkOf(new Bin(), 0, chunkOf(new Bin(), 0, lodModel));
  const model = new Bin();
  chunkOf(model, 1, new Bin().u16(0x315).u16(0xffff).zeros(60));
  chunkOf(model, 0x18, new Bin().u8(3).bytes(skel.toU8()));
  chunkOf(model, 0x0f, lods);
  return model.toU8();
}

// ---------- Crunch (.crn) ----------

class BitW {
  private bytes: number[] = [];
  private acc = 0;
  private n = 0;
  put(v: number, k: number) { for (let i = k - 1; i >= 0; i--) { this.acc = (this.acc << 1) | ((v >> i) & 1); if (++this.n === 8) { this.bytes.push(this.acc); this.acc = 0; this.n = 0; } } }
  done(): number[] { if (this.n) this.bytes.push(this.acc << (8 - this.n)); return this.bytes; }
}
/** A Huffman model where symbols 0..total−1 all use L bits (code = symbol); written as crnlib's static model. */
function crnModel(w: BitW, total: number): number {
  const L = Math.max(1, Math.ceil(Math.log2(total)));
  w.put(total, 14);
  w.put(21, 5);
  for (let i = 0; i < 21; i++) w.put(5, 3); // every code-length symbol takes 5 bits
  for (let s = 0; s < total; s++) w.put(L, 5); // code-length symbol L itself (code = its value among 0..20)
  return L;
}

/** A one-block 4×4 DXT1 .crn with the given 5:6:5 endpoints and linear selectors (0..3 per pixel, row-major). */
export function makeCrunchDxt1(c0: [number, number, number], c1: [number, number, number], linear: number[]): Uint8Array {
  const tables = new BitW(), ce = new BitW(), cs = new BitW(), lv = new BitW();
  const Lchunk = crnModel(tables, 8), Lep = crnModel(tables, 2), Lsel = crnModel(tables, 2);
  // color endpoints: deltas from 0 → the values themselves
  const L32 = crnModel(ce, 32), L64 = crnModel(ce, 64);
  ce.put(c0[0], L32); ce.put(c0[1], L64); ce.put(c0[2], L32); ce.put(c1[0], L32); ce.put(c1[1], L64); ce.put(c1[2], L32);
  // selectors: 8 symbols of pixel pairs, delta = value (from 0), sym = (d0 + 3) + (d1 + 3) × 7
  const L49 = crnModel(cs, 49);
  for (let j = 0; j < 8; j++) cs.put((linear[j * 2]! + 3) + (linear[j * 2 + 1]! + 3) * 7, L49);
  // level: chunk encoding 0 (one tile), endpoint delta 0, 4 selector deltas 0
  lv.put(0, Lchunk); lv.put(0, Lep);
  for (let k = 0; k < 4; k++) lv.put(0, Lsel);
  const T = tables.done(), CE = ce.done(), CS = cs.done(), LV = lv.done();
  const hsize = 74, tOfs = hsize, ceOfs = tOfs + T.length, csOfs = ceOfs + CE.length, lvOfs = csOfs + CS.length, total = lvOfs + LV.length;
  const h = new Bin();
  h.le = false;
  const u24 = (v: number) => { h.u8(v >> 16).u8((v >> 8) & 255).u8(v & 255); };
  h.u8(0x48).u8(0x78).u16(hsize).u16(0).u32(total - hsize).u16(0).u16(4).u16(4).u8(1).u8(1).u8(0).u16(0).u32(0).u32(0).u32(0);
  u24(ceOfs); u24(CE.length); h.u16(1);
  u24(csOfs); u24(CS.length); h.u16(1);
  u24(0); u24(0); h.u16(0);
  u24(0); u24(0); h.u16(0);
  h.u16(T.length); u24(tOfs);
  h.u32(lvOfs);
  return new Bin().bytes(h.toU8()).bytes(T).bytes(CE).bytes(CS).bytes(LV).toU8();
}

// ---------- Last Light / Redux animations (.m2 / .m3) and .skeleton.bin ----------

export type M2Curve =
  | { one: number[] }
  | { quats: number[][]; times: number[] }
  | { pos: number[][]; times: number[] };
export interface M2Track { bone: number; rot?: M2Curve; pos?: M2Curve }

const M2_QSCALE = 0.000021580504, M2_TSCALE = 1000, M2_PSCALE = 1 / 1000;

function m2Curve(c: M2Curve | undefined, le: boolean, dim: number): Uint8Array {
  const b = new Bin();
  b.le = le;
  if (!c) { b.u32(7 << 16); return b.toU8(); }
  if ('one' in c) { b.u32((2 << 16) | (dim << 24)); b.f32s(...c.one); return b.toU8(); }
  const n = c.times.length;
  if ('quats' in c) {
    b.u32(n | (5 << 16) | (2 << 20) | (4 << 24)).f32(M2_TSCALE);
    for (const t of c.times) b.u16(Math.round(t * M2_TSCALE));
    for (const q0 of c.quats) {
      // "smallest three": drop the largest component (made positive), its index in the low bits of the first two numbers
      let idx = 0;
      for (let k = 1; k < 4; k++) if (Math.abs(q0[k]!) > Math.abs(q0[idx]!)) idx = k;
      const q = q0[idx]! < 0 ? q0.map((v) => -v) : q0, rest = q.filter((_, k) => k !== idx);
      const enc = rest.map((v) => Math.round(v / M2_QSCALE) & ~1);
      enc[0] |= idx >> 1; enc[1] |= idx & 1;
      for (const v of enc) b.i16(v);
    }
    return b.toU8();
  }
  b.u32(n | (4 << 16) | (2 << 20) | (3 << 24)).f32(M2_TSCALE).f32s(M2_PSCALE, M2_PSCALE, M2_PSCALE).f32s(0, 0, 0);
  for (const t of c.times) b.u16(Math.round(t * M2_TSCALE));
  for (const p of c.pos) for (const v of p) b.u16(Math.round(v / M2_PSCALE));
  return b.toU8();
}

/** Track block: bone mask (big-endian words), locators 0, xforms 0, size, offset table, tracks (Redux: only the first bones·2 table entries big-endian). */
function m2Block(tracks: M2Track[], redux: boolean): { block: Uint8Array; tableSize: number } {
  const sorted = [...tracks].sort((a, b) => a.bone - b.bone), stride = redux ? 3 : 2, swapUntil = redux ? sorted.length * 2 : Infinity;
  const tableSize = 32 + sorted.length * stride * 4;
  const curves: Uint8Array[] = [];
  sorted.forEach((t, i) => {
    const be = (k: number) => i * stride + k < swapUntil;
    curves.push(m2Curve(t.rot, !be(0), 4), m2Curve(t.pos, !be(1), 3));
    if (redux) curves.push(m2Curve(undefined, !be(2), 3));
  });
  const offs: number[] = [];
  let at = tableSize;
  for (const c of curves) { offs.push(at); at += c.length; }
  const b = new Bin();
  const mask = [0, 0, 0, 0];
  for (const t of sorted) mask[t.bone >> 5]! |= 1 << (t.bone & 31);
  for (const w of mask) b.u32be(w);
  b.le = false; b.u16(0).u16(0).u32(at).u32(0).u32(0);
  offs.forEach((o, i) => { b.le = !(i < swapUntil); b.u32(o); });
  b.le = true;
  for (const c of curves) b.bytes(c);
  return { block: b.toU8(), tableSize };
}

/**
 * A Last Light (version 14: .m2 + .m3, all big-endian; the .m2 keeps a light copy given by `light`) or Redux (15: one .m2) animation.
 */
export function makeM2(opt: { redux: boolean; crc: number; frames: number; flags?: number; tracks: M2Track[]; light?: M2Track[] }): { m2: Uint8Array; m3: Uint8Array | null } {
  const full = m2Block(opt.tracks, opt.redux), inM2 = opt.redux ? full : m2Block(opt.light ?? opt.tracks, false);
  const mask = new Bin();
  const bits = [0, 0, 0, 0];
  for (const t of opt.tracks) bits[t.bone >> 5]! |= 1 << (t.bone & 31);
  for (const w of bits) mask.u32(w);
  const out = new Bin();
  chunkOf(out, 0, new Bin().u32(opt.redux ? 15 : 14).u32(opt.crc).u16(Math.max(...opt.tracks.map((t) => t.bone)) + 1).u16(0).u32(0).u32(opt.frames).u16(0));
  chunkOf(out, 1, new Bin().u16(opt.flags ?? 0).f32(1).f32s(opt.frames / 30, opt.frames / 30).u32(opt.frames).u16(0).u16(0)
    .bytes(mask.toU8()).u32(inM2.block.length).u32(inM2.tableSize).zeros(16));
  chunkOf(out, 9, inM2.block);
  chunkOf(out, 10, new Bin().u16(0));
  const m3 = opt.redux ? null : new Bin().u32(0).u32(inM2.block.length).u32(full.tableSize).u32(opt.crc).bytes(full.block).toU8();
  return { m2: out.toU8(), m3 };
}

/** *.skeleton.bin (flags 0x14: string table, no sections): version, crc, facefx, motions, bones { name, parent, q, t, u16 }. */
export function makeSkeletonBin(crc: number, motions: string, bones: Array<{ name: string; parent: string; q: number[]; t: number[] }>, locators: Array<{ name: string; parent: string; q: number[]; t: number[] }> = []): Uint8Array {
  const strs: string[] = [], id = (s: string) => { let i = strs.indexOf(s); if (i < 0) { i = strs.length; strs.push(s); } return i; };
  const data = new Bin().u32(8).u32(crc).u32(id('')).u32(id(motions)).u32(bones.length);
  for (const b of bones) data.u32(id(b.name)).u32(id(b.parent)).f32s(...b.q, ...b.t).u16(0);
  data.u32(locators.length); // locators: 37 bytes
  for (const b of locators) data.u32(id(b.name)).u32(id(b.parent)).f32s(...b.q, ...b.t).u8(0);
  const st = new Bin().u32(strs.length);
  for (const s of strs) st.cstr(s);
  const out = new Bin().u8(0x14);
  chunkOf(out, 1, data); chunkOf(out, 2, st);
  return out.toU8();
}

// ---------- Last Light / Redux level.bin (no debug names) ----------

export interface LlEntity { cls: string; name: string; visual: string; pose: number[]; id: number; parent?: number; /** bytes of class fields before the uobject part */ pre?: number; /** attachment bone / locator */ attBone?: string }

/**
 * level.bin of Last Light (redux = false: flags 4, a flags byte in every section) or Redux (flags 0x24, a wrapping section):
 * "levl", u32 size, not packed. Pose: 4×4 by rows; the file keeps 4×3 (rotation rows, position).
 */
export function makeLevelBinLL(ents: LlEntity[], redux: boolean, crc32: (s: string) => number): Uint8Array {
  const strs: string[] = [], id = (s: string) => { let i = strs.indexOf(s); if (i < 0) { i = strs.length; strs.push(s); } return i; };
  const fb = redux ? 0 : 1;
  const sec = (name: string | number, body: Uint8Array) => {
    const b = new Bin().u32(typeof name === 'number' ? name : crc32(name)).u32(body.length + fb);
    if (fb) b.u8(4);
    return b.bytes(body).toU8();
  };
  const els = new Bin().u32(0xffffffff);
  for (const e of ents) {
    const b = new Bin().u32(crc32(e.cls)).u32(0).u32(id(e.attBone ?? '')).u16(e.id).u16(e.parent ?? 0xffff).f32s(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0).zeros(e.pre ?? 0);
    const p = e.pose;
    b.u32(id(e.name)).u8(0).u8(0).f32s(p[0]!, p[1]!, p[2]!, p[4]!, p[5]!, p[6]!, p[8]!, p[9]!, p[10]!, p[12]!, p[13]!, p[14]!).u32(id(e.visual)).u16(0).zeros(8);
    els.bytes(sec(0, b.toU8()));
  }
  let data = new Bin().bytes(sec('startup', new Uint8Array(4))).bytes(sec('entities_params', new Bin().u16(redux ? 30 : 29).toU8())).bytes(sec('entities', els.toU8())).toU8();
  if (redux) data = sec(crc32('level'), data);
  const st = new Bin().u32(strs.length);
  for (const s of strs) st.cstr(s);
  const cfg = new Bin().u8(redux ? 0x24 : 4);
  chunkOf(cfg, 1, data); chunkOf(cfg, 2, st);
  const body = cfg.toU8();
  return new Bin().ascii('levl').u32(body.length).bytes(body).toU8();
}

// ---------- Metro 2033 Steam patches: content.upk*, patched level.bin ----------

/** content.upkN: u32 0, u32 index offset, files from byte 8, index = 8 bytes + chunks 1 (records like .vfi), 2, 3. */
export function makeUpk(files: Array<{ path: string; data: Uint8Array; compress?: boolean }>): Uint8Array {
  const body = new Bin().u32(0).u32(0), recs = new Bin();
  files.forEach((f, i) => {
    const stored = f.compress ? quicklzCompress(f.data) : f.data, key = 0x31 + i, off = body.pos;
    body.bytes(stored);
    recs.u8(key).u8(7).u8(7).u8(7).u32(off).u32(f.data.length).u32(stored.length).u32(f.path.length + 1);
    for (let k = 0; k < f.path.length; k++) recs.u8(f.path.charCodeAt(k) ^ key);
    recs.u8(0);
  });
  const indexOff = body.pos;
  body.u32(0x12345678).u32(0).u32(1).u32(recs.length).bytes(recs.toU8()).u32(2).u32(4).u32(0).u32(3).u32(16).zeros(16);
  const u = body.toU8();
  new DataView(u.buffer, u.byteOffset).setUint32(4, indexOff, true);
  return u;
}

export interface Patch2033Entity { cls: string; name: string; visual: string; pose: number[]; id: number; parent?: number; pre?: number }

/**
 * level.bin from the Metro 2033 Steam patch: "levl", not packed, flags 4, no entities_params; a block outside sections
 * (u32 count + floats) before startup. Object: u8 4, u16 17, class, static data key, u16 id, u16 parent, bone, att_offset 4×4,
 * [class fields], u8 flags, pose 4×4, name, visual.
 */
export function makeLevelBin2033Patch(ents: Patch2033Entity[], crc32: (s: string) => number): Uint8Array {
  const strs: string[] = [], id = (s: string) => { let i = strs.indexOf(s); if (i < 0) { i = strs.length; strs.push(s); } return i; };
  const sec = (name: number, body: Uint8Array) => new Bin().u32(name).u32(body.length + 1).u8(4).bytes(body).toU8();
  const els = new Bin().u32(0xffffffff);
  for (const e of ents) {
    const b = new Bin().u16(17).u32(id(e.cls)).u32(id('')).u16(e.id).u16(e.parent ?? 0xffff).u32(id('')).f32s(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).zeros(e.pre ?? 0);
    b.u8(0).f32s(...e.pose).u32(id(e.name)).u32(id(e.visual)).zeros(6);
    els.bytes(sec(0, b.toU8()));
  }
  const data = new Bin().bytes(sec(0x627370e3, new Uint8Array(8))).u32(2).f32s(1.5, 2.5)
    .bytes(sec(crc32('startup'), new Uint8Array(4))).bytes(sec(crc32('entities'), els.toU8())).toU8();
  const st = new Bin().u32(strs.length);
  for (const s of strs) st.cstr(s);
  const cfg = new Bin().u8(4);
  chunkOf(cfg, 1, data); chunkOf(cfg, 2, st);
  const body = cfg.toU8();
  return new Bin().ascii('levl').u32(body.length).bytes(body).toU8();
}

/** Cloth: .model (header + chunk 2) and .sftmdl_pc (parameters, indices, 36-byte vertices, then constraints). */
export function makeSoftbody(): { model: Uint8Array; sftmdl: Uint8Array } {
  const model = new Bin();
  chunkOf(model, 1, new Bin().u16(0x808).u16(0xffff).zeros(60));
  chunkOf(model, 2, new Bin().cstr('wm\\wm_story').cstr('geometry\\default_aref').cstr('materials\\cloth'));
  const s = new Bin().u8(1).u32(0x1fdf).u32(4).u32(0xabcd).u8(0).f32s(1.5, 0.8, 0.8, 10).u8(0).f32(0.1).u8(0).f32(0.05);
  s.u32(3).u32(3).u32(36).u16(0).u16(1).u16(2);
  for (const [x, y, u] of [[0, 0, 0], [1, 0, 1024], [0, -1, 2048]]) s.f32s(x!, y!, 0).u8(127).u8(127).u8(255).u8(0).zeros(4).f32s(0, 0, 1).i16(u!).i16(512);
  s.zeros(40); // constraints
  return { model: model.toU8(), sftmdl: s.toU8() };
}
