// Splinter Cell: Conviction (LEAD): Xbox 360 LZX pages, the EPCK container with a sparse package assembled from two
// containers, LEAD package tables and a LeadMesh read as a StaticMesh.
import { describe, expect, it } from 'vitest';
import { lzxDecompress, xmemDecompress } from '@gmvjs/codecs';
import { isEpck, parseLeadSkeleton, leadHash, leadMaterialTextures, leadObjectRecords, leadTexture, openLeadUmd, parseLeadMesh, readLeadUmd } from '../src/lead';
import { readProps, UPackage, UReader } from '../src/ue2pkg';
import { loadUe2StaticMesh } from '../src/ue2mesh';
import { W } from '@gmvjs/test-utils/ue2';

const blob = (u: Uint8Array, name: string) => Object.assign(new Blob([u.slice().buffer]), { name });

/** MSB-first bits packed into little-endian 16-bit words (the LZX bitstream). */
class Bits {
  words: number[] = []; acc = 0; n = 0;
  put(v: number, n: number) { for (let i = n - 1; i >= 0; i--) { this.acc = (this.acc << 1) | ((v >> i) & 1); if (++this.n === 16) { this.words.push(this.acc); this.acc = 0; this.n = 0; } } return this; }
  align() { if (this.n) this.put(0, 16 - this.n); return this; }
  get u(): Uint8Array { const o = new Uint8Array(this.words.length * 2); this.words.forEach((w, i) => { o[i * 2] = w & 255; o[i * 2 + 1] = w >> 8; }); return o; }
}

/** One verbatim block of literals: all 256 literals with 8-bit codes (so a literal's code is the byte itself). */
function lzxLiterals(data: Uint8Array): Uint8Array {
  const b = new Bits().put(0, 1).put(1, 3).put(data.length >> 8, 16).put(data.length & 255, 8);
  // pretree with symbols 0 and 9 (1-bit codes "0" and "1"): 9 turns length 0 into 8
  const pretree = (a: number, c: number) => { for (let i = 0; i < 20; i++) b.put(i === a || i === c ? 1 : 0, 4); };
  pretree(0, 9); for (let i = 0; i < 256; i++) b.put(1, 1);
  pretree(0, 1); for (let i = 0; i < 34 * 8; i++) b.put(0, 1); // no matches
  pretree(0, 1); for (let i = 0; i < 249; i++) b.put(0, 1); // empty length tree
  for (const x of data) b.put(x, 8);
  return b.align().u;
}

describe('LZX (XMemCompress)', () => {
  it('verbatim block of literals', () => {
    const data = new TextEncoder().encode('Splinter Cell: Conviction — LEAD');
    expect(new TextDecoder().decode(lzxDecompress(lzxLiterals(data), 0, 1e9, data.length))).toBe('Splinter Cell: Conviction — LEAD');
  });
  it('uncompressed block with the stored R0–R2; XMem frames prefixed by a big-endian size', () => {
    const raw = [1, 2, 3, 4, 5, 6, 7];
    const b = new Bits().put(0, 1).put(3, 3).put(0, 16).put(raw.length, 8).align();
    const s = new W().bytes(b.u).i32(1).i32(1).i32(1).bytes(raw).u8(0).u;
    expect([...lzxDecompress(s, 0, s.length, raw.length)]).toEqual(raw);
    const framed = new Uint8Array([s.length >> 8, s.length & 255, ...s, 0, 0]);
    expect([...xmemDecompress(framed, 0, framed.length, raw.length)]).toEqual(raw);
  });
});

// ---------- a LEAD package with a StaticMesh and its LeadMesh ----------
const rec = (name: number, kind: number, body: Uint8Array) => new W().i32(body.length).i32(name).i32(kind).i32(0x40174bc5).bytes(body).u;
const u32 = (v: number) => new W().i32(v).u;
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };

function leadMesh(): Uint8Array {
  const vb = new W();
  const v = (x: number, y: number, z: number) => vb.f32(x).f32(y).f32(z).u16(0).u16(0).u16(1024).u16(2048).bytes([128, 128, 255, 0, 128, 255, 128, 0, 255, 128, 128, 0]);
  v(0, 0, 0); v(100, 0, 0); v(0, 100, 0);
  const ib = new W().u16(0).u16(1).u16(2).u;
  const item = cat(
    rec(0x41b23fd3, 5, cat(rec(0x5aeaa45a, 8, u32(3)), rec(0xd7fe4b2b, 8, u32(32)), rec(0x8f90d70b, 9, vb.u))),
    rec(0xa3e27d55, 5, cat(rec(0xc0f5878a, 8, u32(3)), rec(0xd7fe4b2b, 8, u32(2)), rec(0x8f90d70b, 9, ib))),
  );
  const arr = rec(0xfd05cc84, 0x12, cat(u32(1), u32(item.length), item));
  const body = cat(rec(0xf4bf0eaa, 8, new Uint8Array([0])), arr);
  return cat(u32(0), u32(body.length), body);
}

/**
 * LEAD package: v100/90, the extra i32 before the flags, u32 names in the tables, names without nulls and flags.
 * Blacklist (v102): one more u32 after an export's flags; from licensee 115 a u32 before every name. `stub` replaces
 * the LeadMesh's bytes (Blacklist keeps the geometry in the .ass).
 */
function leadPackage(lic = 90, ver = 100, stub?: Uint8Array): Uint8Array {
  const names = ['None', 'Core', 'Engine', 'Package', 'Class', 'StaticMesh', 'LeadMesh', 'Tri', 'Tri_l3d', 'All', 'CollisionShape', 'Group', 'Tag', 'DrawScale', 'Location', 'Vector', 'Matrix', 'Plane', 'XPlane', 'YPlane', 'ZPlane', 'WPlane', 'X', 'Y', 'Z', 'W'];
  const ni = (s: string) => names.indexOf(s);
  const mesh = stub ?? leadMesh(), sm = new W().i32(0).u;
  const w = new W();
  w.i32(0x9e2a83c1).u16(ver).u16(lic).i32(0).i32(1);
  const hdr = w.b.length;
  w.i32(0).i32(0).i32(0).i32(0).i32(0).i32(0); // tables, patched below
  while (w.b.length < 64) w.u8(0);
  const no = w.b.length;
  for (const n of names) { if (ver === 102 && lic >= 115) w.i32(0); w.idx(n.length).bytes([...n].map((c) => c.charCodeAt(0))); }
  const offSm = w.b.length; w.bytes(sm);
  const offMesh = w.b.length; w.bytes(mesh);
  const io = w.b.length;
  const imp: Array<[string, string, number, number]> = [['Core', 'Package', 0, ni('Engine')], ['Core', 'Class', -1, ni('StaticMesh')], ['Core', 'Class', -1, ni('LeadMesh')], ['Core', 'Class', -1, ni('CollisionShape')]];
  for (const [p, c, o, n] of imp) w.i32(ni(p)).i32(ni(c)).i32(o).i32(n);
  const eo = w.b.length;
  const exp = (cls: number, outer: number, name: number, size: number, off: number) => { w.idx(cls).idx(0).i32(outer).i32(name).i32(0x00050000); if (ver === 102) w.i32(0); w.idx(size); if (size > 0) w.idx(off); };
  exp(-4, 0, ni('All'), 0, 0); // an empty object
  exp(-2, 0, ni('Tri'), sm.length, offSm);
  exp(-3, 0, ni('Tri_l3d'), mesh.length, offMesh);
  exp(-4, 0, ni('CollisionShape') | (26 << 19), 0, 0); // number 26 (stored × 8 in the high half)
  const dv = new DataView(new ArrayBuffer(24));
  [names.length, no, 4, eo, imp.length, io].forEach((v, i) => dv.setInt32(i * 4, v, true));
  const u = w.u; u.set(new Uint8Array(dv.buffer), hdr);
  return u;
}

/** EPCK container with stored pages; files: [path, size, chunks [offset in the file, bytes]]. */
function epck(files: Array<[string, number, Array<[number, Uint8Array]>]>, xor = 0xb7, plain = false): Uint8Array {
  const s = new W().str('SC6_pcbranch_TEST').idx(files.length);
  files.forEach(([p, size], i) => s.i32(0x1000 + i).str(p.slice(p.lastIndexOf('\\') + 1)).str(p).idx(size));
  let packed = 0;
  const data: number[] = [];
  s.idx(files.length);
  files.forEach(([, , chunks], i) => {
    s.i32(0x1000 + i).idx(chunks.length);
    for (const [orig, bytes] of chunks) { s.idx(orig).idx(packed).idx(bytes.length); packed += bytes.length; for (const b of bytes) data.push(b ^ xor); }
  });
  const start = Math.ceil(s.b.length / 0x20000) * 0x20000;
  while (s.b.length < start) s.u8(0);
  s.bytes(data);
  return plain ? s.u : epckStream(s.u);
}

/** EPCK container of an unpacked stream (stored pages). */
function epckStream(stream: Uint8Array): Uint8Array {
  const pageSize = 4096, pages = Math.ceil(stream.length / pageSize);
  const table = new W().idx(pages);
  for (let i = 0; i < pages; i++) table.idx(0).u8(0);
  return new W().bytes([0x45, 0x50, 0x43, 0x4b]).i32(pageSize).i32(stream.length).i32(0).u8(0x80).i32(table.b.length).i32(table.b.length).i32(0).bytes(table.u).bytes(stream).u;
}

describe('Splinter Cell: Conviction (LEAD)', () => {
  it('LeadMesh records: sections with a vertex buffer and 16-bit triangles', () => {
    const m = leadMesh();
    expect(leadObjectRecords(m).map((r) => r.kind)).toEqual([8, 0x12]);
    const [s] = parseLeadMesh(m);
    expect([...s!.verts]).toEqual([0, 0, 0, 100, 0, 0, 0, 100, 0]);
    expect([...s!.indices]).toEqual([0, 1, 2]);
    expect([...s!.normals!.slice(0, 3)]).toEqual([0, 0, 1]);
  });

  it('LeadMesh without the size before its records (a few PEC meshes): records found by parsing to the end', () => {
    const m = leadMesh(), body = m.subarray(8);
    const u = cat(new Uint8Array([4, 0, 0, 0, 0x20, 8, 0xbd, 0xac, 0xbf, 0xa6, 0x9d, 0x8c, 0, 0, 0, 0, 0x8d, 0]), body, u32(4));
    const [s] = parseLeadMesh(u);
    expect([...s!.indices]).toEqual([0, 1, 2]);
  });

  it('package tables: u32 names with a number, imports of four u32', async () => {
    const u = leadPackage();
    const pkg = await UPackage.open(async (s, e) => u.subarray(s, e), u.length, 'test.usx', { lead: true });
    expect(pkg.lead && !pkg.sct).toBe(true);
    expect(pkg.names[8]).toBe('Tri_l3d');
    expect(pkg.imports.map((i) => i.name)).toEqual(['Engine', 'StaticMesh', 'LeadMesh', 'CollisionShape']);
    expect(pkg.exports.map((e) => `${e.className}:${e.name}`)).toEqual(['CollisionShape:All', 'StaticMesh:Tri', 'LeadMesh:Tri_l3d', 'CollisionShape:CollisionShape_26']);
  });

  it('NPC presets (legopresets/*.ulx) are licensee 81 with the same extra i32 before the flags', async () => {
    const u = leadPackage(81);
    const pkg = await UPackage.open(async (s, e) => u.subarray(s, e), u.length, 'test.ulx', { lead: true });
    expect(pkg.exports.map((e) => e.name)).toEqual(['All', 'Tri', 'Tri_l3d', 'CollisionShape_26']);
    expect(UPackage.fromBytes(u, 'test.ulx').lead).toBe(true);
  });

  it('a preset attachment matrix (BoneMat: rows XPlane…WPlane in the bone frame) into our space', async () => {
    const { leadBoneMat } = await import('../src/leadlego');
    const pkg = UPackage.fromBytes(leadPackage(), 'test.usx'), n = (s: string) => pkg.names.indexOf(s);
    const plane = (x: number, y: number, z: number, w: number) => {
      const t = new W();
      ([['X', x], ['Y', y], ['Z', z], ['W', w]] as const).forEach(([k, v]) => t.i32(n(k)).u8(0x24).f32(v));
      return t.i32(n('None')).u;
    };
    // a 90° turn about Z and a 17 cm offset along the bone
    const m = new W();
    ([['XPlane', plane(0, 1, 0, 0)], ['YPlane', plane(-1, 0, 0, 0)], ['ZPlane', plane(0, 0, 1, 0)], ['WPlane', plane(17, 2, 0, 1)]] as const)
      .forEach(([k, v]) => m.i32(n(k)).u8(0x5a).i32(n('Plane')).u8(v.length).bytes(v));
    m.i32(n('None'));
    const M = leadBoneMat(pkg, { name: 'BoneMat', type: 10, index: 0, value: { struct: 'Matrix', data: m.u } })!;
    // mirrored Y: the turn goes the other way, the offset is in metres with y negated
    expect(Array.from(M).map((v) => Math.round(v * 100) / 100 + 0)).toEqual([0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0.17, -0.02, 0, 1]);
  });

  it('detected by its name table; properties with u32 names, a stripped value is skipped', () => {
    const pkg = UPackage.fromBytes(leadPackage(), 'test.usx');
    expect(pkg.lead).toBe(true);
    const n = (s: string) => pkg.names.indexOf(s);
    const w = new W()
      .i32(n('Group')).u8(0x26) // a name tag without its value
      .i32(n('Tag')).u8(0x26).i32(n('Tri'))
      .i32(n('DrawScale')).u8(0x24).f32(2)
      .i32(n('Location')).u8(0x3a).i32(n('Vector')).f32(1).f32(2).f32(3)
      .i32(n('None'));
    const p = readProps(pkg, new UReader(w.u, 100, 90));
    expect([...p.keys()]).toEqual(['Tag', 'DrawScale', 'Location']);
    expect(p.get('Tag')!.value).toBe('Tri');
    expect(p.get('DrawScale')!.value).toBe(2);
  });

  it('a sparse package assembled from two containers; the StaticMesh takes its geometry from LeadMesh', async () => {
    const u = leadPackage(), path = 'staticmeshes\\test.usx';
    // the shared container has the header and the tables, the level one has the objects
    const io = new DataView(u.buffer).getInt32(36, true);
    const shared = blob(epck([[path, u.length, [[0, u.subarray(0, 120)], [io, u.subarray(io)]]]]), 'Conviction.umd');
    const level = blob(epck([[path, u.length, [[120, u.subarray(120, io)]]]]), '01_Level.umd');
    expect(isEpck(new Uint8Array(await shared.slice(0, 4).arrayBuffer()))).toBe(true);
    const dir = await readLeadUmd(level);
    expect(dir.files[0]!.chunks).toEqual([{ orig: 120, packed: 0, size: io - 120 }]);
    // opened alone, the level container lacks the header: the shared one is found among the siblings
    const a1 = await openLeadUmd(level, [level, shared]);
    const a2 = await openLeadUmd(shared, [level, shared]);
    expect(a1.entries.length).toBe(0);
    expect(a2.entries.map((e) => e.path)).toEqual(['test/tri.ue2sm']);
    // the archive also lists the levels whose header is in it, read as a whole
    const map = blob(epck([['maps\\_single\\m.unr', u.length, [[0, u]]]]), 'Level.umd');
    const a3 = await openLeadUmd(map, [map]);
    expect(a3.entries.map((e) => e.path)).toEqual(['maps/_single/m.unr']);
    expect((await a3.read(a3.entries[0]!)).length).toBe(u.length);
    const m = await loadUe2StaticMesh(a2.fileOf(a2.entries[0]!));
    expect(m.meshes[0]!.vertexCount).toBe(3);
    expect([...m.meshes[0]!.pos.slice(3, 6)]).toEqual([1, -0, 0]);
  });

  it('.ass: a texture found by id (resources in the order of the directory list); a LeadMaterial gives the colour map id', async () => {
    const res = (w: number, px: number[]) => cat(rec(0xda999597, 0x68, u32(1)), rec(0xd7948cb7, 0x68, u32(10)), rec(0x7a355811, 0x28, u32(1)), rec(0xb7373755, 0x28, u32(w)), rec(0x9a4f20dd, 0x28, u32(w)), rec(0x8f90d70b, 0x19, new Uint8Array(px)));
    const a = res(1, [7]), b = res(2, [10, 20, 30, 40]);
    const item = (id: number, size: number) => { const x = cat(rec(0x76169c9b, 8, u32(id)), rec(0xf12b7ed1, 8, u32(size))); return cat(u32(x.length), x); };
    const list = rec(0x0b9c9184, 2, cat(u32(2), item(0x111, a.length), item(0x222, b.length)));
    const ass = blob(epckStream(cat(u32(5), u32(list.length), list, a, b)), 'Level.ass');
    const umd = blob(epck([['x.usx', 4, []]]), 'Level2.umd');
    await openLeadUmd(umd, [umd, ass]);
    const t = await leadTexture(0x222);
    expect([t!.width, t!.height, ...t!.rgba.slice(4, 8)]).toEqual([2, 2, 20, 20, 20, 255]);
    expect(await leadTexture(0x333)).toBeNull();
    const ref = (name: number, v: number) => new W().i32(8).i32(name).i32(1).i32(0xf855354d).i32(v).i32(0).u;
    const body = cat(ref(0xbd7d8f02, 0x222), ref(0x95e5753d, 0x111));
    expect(leadMaterialTextures(cat(u32(0), u32(body.length), body))).toEqual({ diffuse: 0x222, normal: 0x111, specular: 0 });
  });

  it('skeleton: big-endian Bone records with world rotation, world position, index and parent', () => {
    const be = new W();
    const f32 = (v: number) => { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v); be.bytes(new Uint8Array(d.buffer)); };
    const u32b = (v: number) => be.bytes([v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]);
    const bone = (name: string, i: number, parent: number, z: number, blacklist = false) => {
      // Conviction: FFFFFFFF "Bone" hash 6; Blacklist: hash 8 (the first bone right after the "Sklt" head, the others after FFFFFFFF)
      if (!blacklist) { u32b(0xffffffff); be.bytes([0x42, 0x6f, 0x6e, 0x65]); } else if (i) u32b(0xffffffff);
      u32b(0x3ade68b1); u32b(blacklist ? 8 : 6);
      for (let k = 0; k < 4; k++) { f32(0); f32(0); f32(0); f32(1); } // world, inverse, local, inverse
      f32(0); f32(0); f32(z); f32(0); f32(0); f32(0); f32(0); // world position, distance, local position
      be.bytes([0, i, (parent >> 8) & 255, parent & 255, 0, 0, 0xff, 0xff]);
      u32b(0xfffffffe); u32b(0x12345678); u32b(name.length); be.bytes([...name].map((c) => c.charCodeAt(0)));
    };
    bone('Root', 0, -1, 90); bone('Spine', 1, 0, 100);
    const b = parseLeadSkeleton(be.u);
    expect(b.map((x) => [x.name, x.parent, x.t[2]])).toEqual([['Root', -1, 90], ['Spine', 0, 100]]);
    expect(b[1]!.q).toEqual([0, 0, 0, 1]);
    // Blacklist
    be.b.length = 0;
    u32b(0xffffffff); be.bytes([0x53, 0x6b, 0x6c, 0x74]); u32b(0x3ade68b1); u32b(10); f32(1); be.bytes([0x64, 2, 0x15, 0x1f, 0, 0x15]);
    bone('Root', 0, -1, 93, true); bone('Hips', 1, 0, 94, true); bone('Spine', 2, 1, 103, true);
    expect(parseLeadSkeleton(be.u).map((x) => [x.name, x.parent, x.t[2]])).toEqual([['Root', -1, 93], ['Hips', 0, 94], ['Spine', 1, 103]]);
  });
});

describe('Splinter Cell: Conviction animations (AnimationsBundle)', () => {
  /** A packed rotation: index of the dropped component in the top 2 bits, three 10-bit components from the low bits up. */
  const pack = (i: number, a: number, b: number, c: number) => ((i << 30) | (Math.round(c / (Math.SQRT1_2 / 511.5) + 511.5) << 20) | (Math.round(b / (Math.SQRT1_2 / 511.5) + 511.5) << 10) | Math.round(a / (Math.SQRT1_2 / 511.5) + 511.5)) >>> 0;
  /** A clip: bones 0 and 1 every frame (2 frames), bone 2 by keys (2 keys), the path with heading and position. */
  const clip = () => {
    const u = new Uint8Array(0x200), dv = new DataView(u.buffer);
    dv.setUint32(0, 0x1a446e41, true); dv.setUint32(4, 0x107, true);
    u[0x14] = 0b011; u[0x30] = 0b100;
    dv.setFloat32(0xa0, 1 / 15, true);
    const T = (k: number, at: number) => dv.setUint32(0xa4 + k * 4, at / 4, true);
    // the path at 0xc4: heading (i16), x, y, z (f32), 2 frames each
    let p = 0xc4;
    const track = (type: number, ch: number, vals: number[]) => {
      const size = 12 + vals.length * (type === 4 ? 2 : 4), sz = (size + 3) & ~3;
      dv.setUint32(p, sz, true); u[p + 4] = type; u[p + 6] = ch; u[p + 7] = 0x3f; dv.setUint16(p + 8, vals.length, true); dv.setUint16(p + 10, 15, true);
      vals.forEach((v, i) => (type === 4 ? dv.setInt16(p + 12 + i * 2, v, true) : dv.setFloat32(p + 12 + i * 4, v, true)));
      p += sz;
    };
    T(2, p);
    track(4, 1, [16384, 0]); track(3, 3, [10, 10]); track(3, 4, [0, 0]); track(3, 5, [90, 80]);
    p += 4;
    // rotations every frame, frame by frame: 2 bones × 2 frames (frame 1: the hips 90° about Z)
    T(5, p);
    dv.setUint32(p, 16 + 16, true); u[p + 4] = 8; u[p + 7] = 0x3e; dv.setUint16(p + 8, 8, true); dv.setUint16(p + 10, 2, true); dv.setUint32(p + 12, 15, true);
    [pack(0, 0, 0, 0), pack(0, 0, 0, 0), pack(0, 0, 0, 0), pack(0, 0, 0, Math.SQRT1_2)].forEach((w, i) => dv.setUint32(p + 16 + i * 4, w, true));
    p += 32;
    // key rotations: bone 2, keys at 0 and 1/15 s
    T(6, p);
    dv.setUint32(p, 16 + 8 + 8, true); u[p + 4] = 10; dv.setUint16(p + 8, 2, true); dv.setUint32(p + 12, 4, true);
    dv.setFloat32(p + 16, 0, true); dv.setFloat32(p + 20, 1 / 15, true);
    dv.setUint32(p + 24, pack(0, 0, 0, 0), true); dv.setUint32(p + 28, pack(0, 0.5, 0, 0), true);
    return u;
  };

  it('packed rotations: the dropped largest component by its index, the others over ±1/√2', async () => {
    const { leadQuat } = await import('../src/leadanim');
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 2));
    near(leadQuat(0x1ff7fdff), [1, 0, 0, 0]);
    near(leadQuat(pack(0, 0, 0, Math.SQRT1_2)), [Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
    near(leadQuat(pack(2, 0.6, 0, 0)), [0.6, 0, 0.8, 0]);
  });

  it('a clip: bone masks, rotations every frame, key rotations and the path', async () => {
    const { parseLeadClip } = await import('../src/leadanim');
    const c = parseLeadClip(clip());
    expect([c.frames, c.fps, c.rotBones, c.keyBones, c.keyTimes.length]).toEqual([2, 15, [0, 1], [2], 2]);
    expect(Array.from(c.pos!)).toEqual([10, 0, 90, 10, 0, 80]);
    expect(Array.from(c.yaw!)).toEqual([16384, 0]);
    // a bone of the third mask carries x, y, z after its rotation in every frame (debris of breaking walls)
    const w = clip(), wd = new DataView(w.buffer), at = 0x180;
    w[0x4c] = 0b10; wd.setUint32(0xa4 + 5 * 4, at / 4, true);
    wd.setUint32(at, 16 + 2 * 20, true); w[at + 4] = 8; wd.setUint16(at + 8, 20, true); wd.setUint16(at + 10, 2, true); wd.setUint32(at + 12, 15, true);
    [0, 1].forEach((f) => { const q = at + 16 + f * 20; wd.setUint32(q, 0x1ff7fdff, true); wd.setUint32(q + 4, 0x1ff7fdff, true); wd.setFloat32(q + 8, 10 + f, true); wd.setFloat32(q + 12, 20, true); wd.setFloat32(q + 16, 30, true); });
    const d = parseLeadClip(w);
    expect([d.rotBones, d.posBones, Array.from(d.bonePos)]).toEqual([[0, 1], [1], [10, 20, 30, 11, 20, 30]]);
    // without the rotation block (a few clips): only the path
    const u = clip();
    new DataView(u.buffer).setUint32(0xa4 + 5 * 4, 0, true);
    const p = parseLeadClip(u);
    expect([p.frames, p.rotBones.length, p.rot.length, p.pos!.length]).toEqual([2, 0, 0, 6]);
  });

  it('the bundle directory with names from the debug info; the clip on a skeleton: bind · rotation, the path turned by the heading', async () => {
    const { leadMotion, parseLeadClip, readLeadBundle } = await import('../src/leadanim');
    const body = clip(), u = new Uint8Array(0x28 + 8 + 64 + body.length), dv = new DataView(u.buffer);
    dv.setUint32(0, 1, true); dv.setUint32(4, 2, true); dv.setUint32(12, 0x28, true);
    dv.setUint32(0x28, 2, true);
    // a whole clip and its streamed piece (left out)
    dv.setUint32(0x30, 0x1234, true); dv.setUint32(0x34, 72, true); dv.setUint32(0x38, body.length, true); u.set([0x6d, 0x61, 0x62], 0x3c);
    dv.setUint32(0x50, 0x5678, true); dv.setUint32(0x54, 72, true); dv.setUint32(0x58, 16, true); u.set([0x4d, 0x61, 0x42], 0x5c);
    u.set(body, 0x28 + 72);
    const dbg = new Uint8Array(4 + 164), dd = new DataView(dbg.buffer);
    dd.setUint32(0, 1, true); dd.setUint32(4, 0x1234, true); dbg.set(new TextEncoder().encode('npc_idle_0.mab'), 8);
    const list = await readLeadBundle(blob(u, 'Animations.bundle'), blob(dbg, 'Animations.bundleDebugInfo'));
    expect(list.map((e) => [e.name, e.off, e.size])).toEqual([['npc_idle_0', 0x28 + 72, body.length]]);
    // OnDemand bundles: no head, the directory at 0 and offsets from the start of the file
    const od = new Uint8Array(8 + 32 + body.length), odv = new DataView(od.buffer);
    odv.setUint32(0, 1, true); odv.setUint32(8, 0x1234, true); odv.setUint32(12, 40, true); odv.setUint32(16, body.length, true); od.set([0x6d, 0x61, 0x62], 20); od.set(body, 40);
    expect((await readLeadBundle(blob(od, 'Animations.bundle'), blob(dbg, 'x'))).map((e) => [e.name, e.off])).toEqual([['npc_idle_0', 40]]);
    const bytes = new Uint8Array(await list[0]!.blob.slice(list[0]!.off, list[0]!.off + list[0]!.size).arrayBuffer());
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const nodes = [{ name: 'Root', parent: -1, local: I, offset: I }, { name: 'Hips', parent: 0, local: I, offset: I }, { name: 'Spine', parent: 1, local: I, offset: I }];
    const m = leadMotion('npc_idle_0', parseLeadClip(bytes), nodes, 0.01);
    expect([...m.chan.keys()].sort()).toEqual([0, 1, 2]);
    // frame 1: heading −90° relative: the root turns about Z (mirrored: +90°) and so does the path: (10, 0) → (0, −10), from the start
    // (−10, −10), mirrored (−10, 10)
    const r1 = m.chan.get(0)!.rot![1]![1];
    expect(r1[0]).toBeCloseTo(Math.SQRT1_2, 3); expect(r1[3]).toBeCloseTo(Math.SQRT1_2, 3);
    const p1 = m.chan.get(0)!.pos![1]![1];
    expect(p1[0]).toBeCloseTo(-0.1, 4); expect(p1[1]).toBeCloseTo(0.1, 4); expect(p1[2]).toBeCloseTo(0.8, 4);
    // the hips: 90° about Z in the game, −90° mirrored
    const h1 = m.chan.get(1)!.rot![1]![1];
    expect(h1[0]).toBeCloseTo(Math.SQRT1_2, 2); expect(h1[3]).toBeCloseTo(-Math.SQRT1_2, 2);
    expect(m.chan.get(2)!.rot!.map(([t]) => Math.round(t * 1000) / 1000)).toEqual([0, 1]);
  });

  it('props: scene clips by the skeleton family or the mesh name, fitting the skeleton', async () => {
    const { leadPropClips } = await import('../src/leadanim');
    // a clip head: AnD and the rotation mask with bones 0…last
    const head = (last: number) => { const u = new Uint8Array(0x90); u.set([0x41, 0x6e, 0x44, 0x1a]); for (let b = 0; b <= last; b++) u[0x14 + (b >> 3)] |= 1 << (b & 7); return u; };
    const data = [head(22), head(0), head(6), head(16)], all = new Uint8Array(0x90 * data.length);
    data.forEach((u, i) => all.set(u, i * 0x90));
    const b = blob(all, 'Animations.bundle');
    const clips = ['m07_lincm_se231_spec_carcrash_car_1', 'obj_weaponcart', 'c04_modzo_se195_spec_forklift', 'm00_sexx_hummerexit_dooropenings_1'].map((name, i) => ({ name, blob: b, off: i * 0x90, size: 0x90 }));
    expect((await leadPropClips(clips, 'sk_policecar_01', 23, 'CAR_0_Root')).map((c) => c.name)).toEqual(['m07_lincm_se231_spec_carcrash_car_1']);
    expect((await leadPropClips(clips, 'sk_hummer_01', 23, 'CAR_0_Root')).map((c) => c.name)).toEqual(['m07_lincm_se231_spec_carcrash_car_1', 'm00_sexx_hummerexit_dooropenings_1']);
    expect((await leadPropClips(clips, 'sk_c00_forklift_01', 9, 'Cust100_0_Root')).map((c) => c.name)).toEqual(['c04_modzo_se195_spec_forklift']);
  });
});

describe('Splinter Cell: Blacklist (LEAD, packages v102)', () => {
  it('resource ids: CRC-32 (MSB first, initial 0, final ~0) of the lower-case object path', () => {
    expect(leadHash('pk-adv_01-objects.all.adv_01_misroomshelf_02_l3d')).toBe(0x36a14a54);
    expect(leadHash('')).toBe(0xffffffff);
  });

  it('package tables: a u32 before every name (licensee ≥ 115), one more u32 after the export flags', async () => {
    for (const lic of [113, 116]) {
      const u = leadPackage(lic, 102);
      const pkg = await UPackage.open(async (s, e) => u.subarray(s, e), u.length, 'test.usx', { lead: true });
      expect([pkg.ver, pkg.lic, pkg.names[8]]).toEqual([102, lic, 'Tri_l3d']);
      expect(pkg.exports.map((e) => `${e.className}:${e.name}`)).toEqual(['CollisionShape:All', 'StaticMesh:Tri', 'LeadMesh:Tri_l3d', 'CollisionShape:CollisionShape_26']);
      expect(UPackage.fromBytes(u, 'test.usx').lead).toBe(true);
    }
  });

  it('a container is a write log: overlapping chunks are applied in directory order, the later one wins', async () => {
    const u = leadPackage(116, 102), path = 'maps\\_single\\s_x\\m.unr';
    const junk = new Uint8Array(200).fill(0xee);
    const umd = blob(epck([[path, u.length, [[0, u.subarray(0, 64)], [40, junk], [0, u]]]], 0), 'S_X_Global_00_strm.umd');
    const a = await openLeadUmd(umd, [umd]);
    expect(a.entries.map((e) => e.path)).toEqual(['maps/_single/s_x/m.unr']);
    expect([...(await a.read(a.entries[0]!))]).toEqual([...u]);
    // PEC-Main.umd / PEC-ADV.umd are stored without EPCK: the stream itself, starting with the build tag
    const plain = blob(epck([['maps\\_single\\s_y\\m.unr', u.length, [[0, u]]]], 0, true), 'PEC-Main.umd');
    const b = await openLeadUmd(plain, [plain]);
    expect([...(await b.read(b.entries[0]!))]).toEqual([...u]);
  });

  it('a plain (not XORed) container; the LeadMesh is a stub and its geometry comes from the .ass by the object path', async () => {
    const stub = new W().i32(0).i32(5).u8(1).u8(0).u;
    const u = leadPackage(116, 102, stub), mesh = leadMesh();
    const umd = blob(epck([['staticmeshes\\bltest.usx', u.length, [[0, u]]]], 0), 'S_TEST_Global_00_strm.umd');
    expect((await readLeadUmd(umd)).xor).toBe(0);
    // .ass version 7: the meshes' list 0x5f463ef9 [id, absolute offset, size]
    const pad = new Uint8Array(9);
    const item = (id: number, off: number, size: number) => { const x = cat(rec(0x76169c9b, 8, u32(id)), rec(0x9ededad3, 8, u32(off)), rec(0xf12b7ed1, 8, u32(size))); return cat(u32(x.length), x); };
    const listLen = rec(0x5f463ef9, 2, cat(u32(1), item(0, 0, 0))).length, at = 8 + listLen + pad.length;
    const list = rec(0x5f463ef9, 2, cat(u32(1), item(leadHash('bltest.tri_l3d'), at, mesh.length)));
    const ass = blob(epckStream(cat(u32(7), u32(list.length), list, pad, mesh)), 'S_TEST_Global_00_strm_m.ass');
    const a = await openLeadUmd(umd, [umd, ass]);
    expect(a.entries.map((e) => e.path)).toEqual(['bltest/tri.ue2sm']);
    const m = await loadUe2StaticMesh(a.fileOf(a.entries[0]!));
    expect(m.meshes[0]!.vertexCount).toBe(3);
    expect([...m.meshes[0]!.pos.slice(3, 6)]).toEqual([1, -0, 0]);
  });
});

describe('Splinter Cell: Blacklist animations (LZX-packed bundles without names)', () => {
  const pack = (i: number, a: number, b: number, c: number) => ((i << 30) | (Math.round(c / (Math.SQRT1_2 / 511.5) + 511.5) << 20) | (Math.round(b / (Math.SQRT1_2 / 511.5) + 511.5) << 10) | Math.round(a / (Math.SQRT1_2 / 511.5) + 511.5)) >>> 0;
  /**
   * A Blacklist clip: version 0x108, five masks (the head 0x1c longer), the first mask lists every animated bone (0–2) and the
   * fourth the key-rotated one (2); the path's tracks follow a 12-byte group head; 10 frames per second.
   */
  const blClip = () => {
    const sh = 0x1c, u = new Uint8Array(0x200 + sh), dv = new DataView(u.buffer);
    dv.setUint32(0, 0x1a446e41, true); dv.setUint32(4, 0x108, true);
    u[0x14] = 0b111; u[0x68] = 0b100;
    dv.setFloat32(0xa0 + sh, 1 / 15, true);
    const T = (k: number, at: number) => dv.setUint32(0xa4 + sh + k * 4, at / 4, true);
    let p = 0xc4 + sh;
    T(2, p); dv.setUint32(p, 12, true); p += 12;
    for (const [ch, v] of [[3, 10], [4, 0], [5, 90]] as const) { dv.setUint32(p, 20, true); u[p + 4] = 3; u[p + 6] = ch; dv.setUint16(p + 8, 2, true); dv.setFloat32(p + 12, v, true); dv.setFloat32(p + 16, v, true); p += 20; }
    T(5, p);
    dv.setUint32(p, 32, true); u[p + 4] = 8; dv.setUint16(p + 8, 8, true); dv.setUint16(p + 10, 2, true); dv.setUint32(p + 12, 10, true);
    [0, 0, 0, Math.SQRT1_2].forEach((z, i) => dv.setUint32(p + 16 + i * 4, pack(0, 0, 0, z), true));
    p += 32;
    T(6, p);
    dv.setUint32(p, 32, true); u[p + 4] = 10; dv.setUint16(p + 8, 2, true); dv.setUint32(p + 12, 4, true);
    dv.setFloat32(p + 20, 0.1, true); dv.setUint32(p + 24, pack(0, 0, 0, 0), true); dv.setUint32(p + 28, pack(0, 0.5, 0, 0), true);
    return u;
  };
  /** An XMem frame (0xFF, big-endian unpacked and packed sizes) of one verbatim LZX block. */
  const xmem = (data: Uint8Array) => { const z = lzxLiterals(data); return new Uint8Array([0xff, data.length >> 8, data.length & 255, z.length >> 8, z.length & 255, ...z]); };

  it('the directory (count, 1, [hash, offset, size | 0x10000000]); clips unpacked, named by folder and hash; the five-mask head', async () => {
    const { readLeadBundle, leadClipData, leadClipHead, parseLeadClip, leadBodyClip, leadClipFor, leadUniqueClips } = await import('../src/leadanim');
    const c = blClip(), z = xmem(c);
    // Auto: u32 1, u32 2, hash, base 0x14, size; then the OnDemand layout at the base
    const od = cat(u32(1), u32(1), u32(0x00c39ac7), u32(20), u32(0x10000000 | c.length), z);
    const auto = cat(u32(1), u32(2), u32(0x8f8cec5e), u32(0x14), u32(od.length), od);
    const a = await readLeadBundle(blob(auto, 'Animations.bundle'), null, 'npc'), o = await readLeadBundle(blob(od, 'Animations.bundle'), null, 'NpcTask');
    expect(a.map((e) => [e.name, e.key, e.off, e.unpacked])).toEqual([['npc/00c39ac7', '00c39ac7', 0x14 + 20, c.length]]);
    expect(leadUniqueClips([...a, ...o]).map((e) => e.name)).toEqual(['npc/00c39ac7']);
    expect([...await leadClipData(a[0]!)]).toEqual([...c]);
    expect([...await leadClipHead(o[0]!)]).toEqual([...c.subarray(0, 0xa0)]);
    const p = parseLeadClip(await leadClipData(a[0]!));
    // the per-frame bones are the first mask without the fourth one
    expect([p.frames, p.fps, p.rotBones, p.keyBones, Array.from(p.pos!)]).toEqual([2, 10, [0, 1], [2], [10, 0, 90, 10, 0, 90]]);
    // three bones are not a body clip; 13 bones with the hips are, also when the rotations are packed the other way (type 11)
    expect(await leadBodyClip(a[0]!)).toBe('other');
    const body = (type: number) => { const x = blClip(); x[0x14] = 0xff; x[0x15] = 0x1f; const t = new DataView(x.buffer).getUint32(0xc0 + 20, true) * 4; x[t + 4] = type; const z2 = xmem(x); return blob(cat(u32(1), u32(1), u32(7), u32(20), u32(0x10000000 | x.length), z2), 'Animations.bundle'); };
    expect(await leadBodyClip((await readLeadBundle(body(8), null, 'npc'))[0]!)).toBe('body');
    expect(await leadBodyClip((await readLeadBundle(body(11), null, 'npc'))[0]!)).toBe('body11');
    // folders choose between Sam's and the NPCs' clips
    expect([leadClipFor('S_FRE_Worker', 'npc/00c39ac7'), leadClipFor('SAM_Head', 'npc/00c39ac7'), leadClipFor('SAM_Head', 'SamStand/00c39ac7'), leadClipFor('S_FRE_Worker', 'S_FRE_Global/00c39ac7')]).toEqual([true, false, true, false]);
  });

  it('LZX: only the first bytes of a frame when that is all that is wanted', () => {
    const data = new Uint8Array(300).map((_, i) => i & 255);
    expect([...xmemDecompress(xmem(data), 0, 1e9, 300, 17, 16)]).toEqual([...data.subarray(0, 16)]);
  });
});

