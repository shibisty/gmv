// Unreal Engine 2 (Lineage II): decryption, package tables, an RGBA8 texture with the Lineage material tail (licensee ≥ 16),
// Shader → base texture, a StaticMesh from another package with a material via import.
import { describe, expect, it } from 'vitest';
import { decodeL2, hashedNames, isSdc, l2Version, unpackSdc, UPackage, UReader } from '../src/ue2pkg';
import { openUe2Package, unpackRgba } from '../src/ue2archive';
import { ctQuat, loadUe2StaticMesh } from '../src/ue2mesh';
import { l2Encrypt, makeUe2Package, props, W } from '@gmvjs/test-utils/ue2';

const blob = (u: Uint8Array, name: string) => Object.assign(new Blob([u.slice().buffer]), { name });

function texPackage(): Uint8Array {
  const names = ['None', 'Core', 'Engine', 'Package', 'Class', 'Texture', 'Shader', 'Format', 'USize', 'VSize', 'Diffuse', 'TwoSided', 'Wall', 'Wall_m', 'Walls'];
  // class imports: Engine (package), Texture and Shader from Engine
  const imports: Array<[string, string, number, string]> = [['Core', 'Package', 0, 'Engine'], ['Core', 'Class', -1, 'Texture'], ['Core', 'Class', -1, 'Shader'], ['Core', 'Class', -1, 'Package']];
  return makeUe2Package(names, imports, [
    { cls: -4, name: 'Walls', body: (ni) => new W().idx(ni('None')).u },
    { cls: -2, name: 'Wall', outer: 1, body: (ni) => {
      const w = props(ni, [['Format', 1, 5], ['USize', 2, 2], ['VSize', 2, 2]]);
      w.i32(0); // Lineage II: a field after the material properties
      w.idx(1).i32(0).idx(16).bytes([0, 0, 255, 255, 0, 255, 0, 255, 255, 0, 0, 255, 255, 255, 255, 128]).i32(2).i32(2).u8(1).u8(1); // BGRA mip
      return w.u;
    } },
    { cls: -3, name: 'Wall_m', outer: 1, body: (ni) => props(ni, [['Diffuse', 5, 2], ['TwoSided', 3, true]]).i32(0).u },
  ]);
}

function meshPackage(): Uint8Array {
  const names = ['None', 'Core', 'Engine', 'Package', 'Class', 'StaticMesh', 'Shader', 'Materials', 'Material', 'Box', 'L2Tex', 'Walls', 'Wall_m'];
  const imports: Array<[string, string, number, string]> = [['Core', 'Package', 0, 'Engine'], ['Core', 'Class', -1, 'StaticMesh'], ['Core', 'Package', 0, 'L2Tex'], ['Core', 'Package', -3, 'Walls'], ['Engine', 'Shader', -4, 'Wall_m']];
  return makeUe2Package(names, imports, [{ cls: -2, name: 'Box', body: (ni) => {
    const mats = new W().idx(1); mats.bytes(props(ni, [['Material', 5, -5]]).u);
    const w = props(ni, [['Materials', 9, mats.u]]);
    w.bytes(new Uint8Array(25 + 16));
    w.idx(1).i32(0).u16(0).u16(0).u16(2).u16(1).u16(1); // section: 1 triangle from index 0
    w.bytes(new Uint8Array(25));
    w.idx(3); for (const p of [[0, 0, 0], [100, 0, 0], [0, 100, 0]]) { for (const c of p) w.f32(c); w.f32(0).f32(0).f32(1); } w.i32(0);
    w.idx(0).i32(0).idx(0).i32(0);
    w.idx(1).idx(3); for (const t of [[0, 0], [1, 0], [0, 1]]) w.f32(t[0]!).f32(t[1]!); w.i32(0).i32(0);
    w.idx(3).u16(0).u16(1).u16(2).i32(0);
    w.idx(0).i32(0).idx(0);
    return w.u;
  } }], 123, 12);
}

describe('Unreal Engine 2 (Lineage II)', () => {
  it('расшифровка Ver111 и Ver121 (ключ по сигнатуре пакета), таблицы пакета', () => {
    const plain = texPackage();
    for (const enc of [l2Encrypt(plain, 111), l2Encrypt(plain, 121, 0x37)]) {
      expect(l2Version(enc)).toBeGreaterThan(100);
      const pkg = UPackage.fromBytes(decodeL2(enc));
      expect([pkg.ver, pkg.lic]).toEqual([123, 16]);
      expect(pkg.exports.map((e) => `${e.className}:${e.name}`)).toEqual(['Package:Walls', 'Texture:Wall', 'Shader:Wall_m']);
      expect(pkg.objPath(3)).toBe('Walls.Wall_m');
    }
    const rsa = l2Encrypt(plain, 111); rsa.set([...'Lineage2Ver413'].flatMap((c) => [c.charCodeAt(0), 0]));
    expect(() => decodeL2(rsa)).toThrow(/RSA/);
  });

  it('пакеты как архивы: Shader ведёт к текстуре, меш берёт материал из другого пакета, Y отражается, сантиметры → метры', async () => {
    const tex = await openUe2Package(blob(l2Encrypt(texPackage(), 121, 0x91), 'L2Tex.utx'));
    expect(tex.entries.map((e) => e.path)).toEqual(['l2tex/walls/wall.utex', 'l2tex/walls/wall_m.utex']);
    const img = unpackRgba((await tex.read(tex.entries[1]!)).slice().buffer);
    expect([img.width, img.height]).toEqual([2, 2]);
    expect(Array.from(img.rgba.subarray(0, 8))).toEqual([255, 0, 0, 255, 0, 255, 0, 255]); // BGRA → RGBA
    const arc = await openUe2Package(blob(l2Encrypt(meshPackage(), 111), 'Boxes.usx'));
    expect(arc.entries.map((e) => e.path)).toEqual(['boxes/box.ue2sm']);
    const m = await loadUe2StaticMesh(arc.fileOf(arc.entries[0]!));
    expect(m.meshes).toHaveLength(1);
    const g = m.meshes[0]!;
    expect(g.texture).toBe('L2Tex.Walls.Wall_m');
    expect(g.image?.width).toBe(2);
    expect(Array.from(g.pos).map((v) => Math.round(v * 100) / 100 + 0)).toEqual([0, 0, 0, 1, 0, 0, 0, -1, 0]);
    expect(Array.from(g.indices)).toEqual([0, 1, 2]);
  });
});

describe('Unreal Engine 2: карта (.unr)', () => {
  it('TerrainInfo с кадром состояния: высоты G16 из другого пакета, слой с текстурой; StaticMeshActor с поворотом и масштабом', async () => {
    const { vec3, rot3 } = await import('@gmvjs/test-utils/ue2');
    const { loadUe2Map, actorMatrix } = await import('../src/ue2map');
    // height package: Height.1_1, G16 2×2, all heights 32768 + 256 (one TerrainScale.Z "step")
    const hn = ['None', 'Core', 'Engine', 'Package', 'Class', 'Texture', 'Format', 'USize', 'VSize', 'Height', '1_1'];
    const hpkg = makeUe2Package(hn, [['Core', 'Package', 0, 'Engine'], ['Core', 'Class', -1, 'Texture'], ['Core', 'Class', -1, 'Package']], [
      { cls: -3, name: 'Height', body: (ni) => new W().idx(ni('None')).u },
      { cls: -2, name: '1_1', outer: 1, body: (ni) => { const w = props(ni, [['Format', 1, 10], ['USize', 2, 2], ['VSize', 2, 2]]); w.i32(0); w.idx(1).i32(0).idx(8); for (let i = 0; i < 4; i++) w.u16(33024); w.i32(2).i32(2).u8(1).u8(1); return w.u; } },
    ]);
    const mn = ['None', 'Core', 'Engine', 'Package', 'Class', 'TerrainInfo', 'StaticMeshActor', 'StaticMesh', 'Texture', 'Shader', 'T_1_1', 'Height', '1_1', 'L2Tex', 'Walls', 'Wall', 'Boxes', 'Box',
      'TerrainMap', 'TerrainScale', 'Location', 'Rotation', 'DrawScale', 'Layers', 'TerrainLayer', 'Vector', 'Rotator', 'Terrain0', 'Actor0', 'UScale', 'VScale'];
    const imports: Array<[string, string, number, string]> = [
      ['Core', 'Package', 0, 'Engine'], ['Core', 'Class', -1, 'TerrainInfo'], ['Core', 'Class', -1, 'StaticMeshActor'],
      ['Core', 'Package', 0, 'T_1_1'], ['Core', 'Package', -4, 'Height'], ['Engine', 'Texture', -5, '1_1'],
      ['Core', 'Package', 0, 'L2Tex'], ['Core', 'Package', -7, 'Walls'], ['Engine', 'Texture', -8, 'Wall'],
      ['Core', 'Package', 0, 'Boxes'], ['Engine', 'StaticMesh', -10, 'Box'],
    ];
    const map = makeUe2Package(mn, imports, [
      { cls: -2, name: 'Terrain0', flags: 0x02070001, body: (ni) => {
        const w = new W().idx(0).idx(0).i32(-1).i32(-1).i32(0); // state frame (Node = 0, no offset)
        const layer = props(ni, [['Texture', 5, -9], ['UScale', 4, 1], ['VScale', 4, 1]]).u;
        w.bytes(props(ni, [['TerrainMap', 5, -6], ['TerrainScale', 10, { struct: 'Vector', data: vec3(100, 100, 256) }], ['Location', 10, { struct: 'Vector', data: vec3(0, 0, 0) }], ['Layers', 10, { struct: 'TerrainLayer', data: layer }]]).u);
        return w.u;
      } },
      { cls: -3, name: 'Actor0', body: (ni) => props(ni, [['StaticMesh', 5, -11], ['Location', 10, { struct: 'Vector', data: vec3(1000, 2000, 300) }], ['Rotation', 10, { struct: 'Rotator', data: rot3(0, 16384, 0) }], ['DrawScale', 4, 2]]).u },
    ]);
    // StaticMesh names in the map's table
    expect(mn).toContain('StaticMesh');
    await openUe2Package(blob(l2Encrypt(hpkg, 121, 0x22), 'T_1_1.utx'));
    await openUe2Package(blob(l2Encrypt(texPackage(), 121, 0x91), 'L2Tex.utx'));
    await openUe2Package(blob(l2Encrypt(meshPackage(), 111), 'Boxes.usx'));
    const file = { name: '1_1.unr', arrayBuffer: async () => l2Encrypt(map, 111).slice().buffer } as never;
    const m = await loadUe2Map(file);
    const terrain = m.meshes.find((x) => x.name.startsWith('Ландшафт'))!;
    expect(terrain.vertexCount).toBe(4);
    expect(Array.from(terrain.pos).map((v) => Math.round(v * 100) / 100 + 0)).toEqual([-1, 1, 2.56, 0, 1, 2.56, -1, 0, 2.56, 0, 0, 2.56]);
    expect(terrain.image?.width).toBe(2);
    const obj = m.meshes.find((x) => x.name.startsWith('объекты'))!;
    // triangle (0,0,0) (100,0,0) (0,100,0) uu: a 90° rotation (Yaw 16384), scale 2, offset (1000, 2000, 300) → Y mirrored, metres
    expect(Array.from(obj.pos).map((v) => Math.round(v * 100) / 100 + 0)).toEqual([10, -20, 3, 10, -22, 3, 8, -20, 3]);
    expect(m.instances?.placements).toHaveLength(1);
    expect(actorMatrix([0, 0, 0], [0, 0, 0], [1, 1, 1]).map((v) => v + 0)).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });
});

describe('Splinter Cell (v100/17)', () => {
  it('StaticMesh: вершины с UV, потоки индексов с ревизиями, материал в секции', async () => {
    const names = ['None', 'Core', 'Engine', 'Package', 'Class', 'StaticMesh', 'Texture', 'Crate', 'SCTex', 'Wood'];
    const imports: Array<[string, string, number, string]> = [['Core', 'Package', 0, 'Engine'], ['Core', 'Class', -1, 'StaticMesh'], ['Core', 'Package', 0, 'SCTex'], ['Engine', 'Texture', -3, 'Wood']];
    const pkg = makeUe2Package(names, imports, [{ cls: -2, name: 'Crate', body: (ni) => {
      const w = new W().idx(ni('None'));
      w.bytes(new Uint8Array(25 + 16));
      w.idx(3); for (const [p, t] of [[[0, 0, 0], [0, 0]], [[100, 0, 0], [1, 0]], [[0, 100, 0], [0, 1]]] as const) { for (const c of p) w.f32(c); w.f32(0).f32(0).f32(1).f32(t[0]).f32(t[1]); } w.i32(2);
      w.idx(3).u16(0).u16(1).u16(2).i32(4); // triangles
      w.idx(6).u16(0).u16(1).u16(1).u16(2).u16(2).u16(0).i32(2); // wire edges
      w.idx(1).i32(0).u16(0).u16(0).u16(2).u16(1).u16(1).i32(0).idx(-4); // section with its material
      w.bytes(new Uint8Array(32));
      return w.u;
    } }], 100, 17);
    const arc = await openUe2Package(blob(pkg, 'SCMeshes.usx'));
    const m = await loadUe2StaticMesh(arc.fileOf(arc.entries[0]!));
    const g = m.meshes[0]!;
    expect(g.texture).toBe('SCTex.Wood');
    expect(Array.from(g.uv)).toEqual([0, 0, 1, 0, 0, 1]);
    expect(Array.from(g.pos).map((v) => Math.round(v * 100) / 100 + 0)).toEqual([0, 0, 0, 1, 0, 0, 0, -1, 0]);
  });
});

describe('Splinter Cell: Chaos Theory', () => {
  it('UMD: каталог в конце файла (компактная длина имени, смещение, размер, флаги)', async () => {
    const { readUmdDirectory, UMD_MAGIC } = await import('../src/umd');
    const body = new TextEncoder().encode('AAAABBBBBB');
    const dir = new W().idx(2);
    for (const [name, off, size] of [['Data\\A.utx', 0, 4], ['Data\\Maps\\B.ini', 4, 6]] as const) { dir.idx(name.length + 1).bytes(new TextEncoder().encode(name + '\0')).i32(off).i32(size).i32(0); }
    const foot = new W().i32(UMD_MAGIC | 0).i32(body.length).i32(body.length + dir.u.length + 20).i32(1).i32(0);
    const all = new Uint8Array([...body, ...dir.u, ...foot.u]);
    expect(await readUmdDirectory(new Blob([all]))).toEqual([{ name: 'Data\\A.utx', offset: 0, size: 4 }, { name: 'Data\\Maps\\B.ini', offset: 4, size: 6 }]);
  });
});

describe('Chaos Theory quaternions', () => {
  const q = (hex: string, packed: boolean) => ctQuat(new UReader(Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)))), packed).map((v) => Math.round(v * 1000) / 1000);
  it('4 bytes: the largest component index in the top 2 bits, then three 10-bit components', () => {
    // a wrist bone: Y largest, a twist about Z
    expect(q('ffddf65f', true)).toEqual([0, 0.995, -0.1, 0]);
    // the same with Z largest
    expect(q('ffddf69f', true)).toEqual([0, -0.1, 0.995, 0]);
  });
  it('6 bytes: index in the high bits of the first two words, 15-bit components', () => {
    // W largest, a finger bent about Z
    const v = q('ffbfffbfe150', false);
    expect(v[0]).toBe(0); expect(v[1]).toBe(0); expect(v[2]).toBeCloseTo(0.187, 2); expect(v[3]).toBeCloseTo(0.982, 2);
  });
});

describe('Chaos Theory Versus (v175)', () => {
  it('names and strings XOR the low byte of their file offset; name references carry a hash', () => {
    // a name entry at file offset 64: length 5, "None\0" XOR (64 + i), flags
    const enc = [...'None\0'].map((c, i) => c.charCodeAt(0) ^ ((64 + 1 + i) & 0xff));
    const r = new UReader(Uint8Array.from([5, ...enc, 0x10, 0, 7, 0x20]), 175);
    expect(r.name(175, 0, 64)).toBe('None');
    // a string in an object at file offset 200: compact length 3, "Hi\0"
    const s = new UReader(Uint8Array.from([3, ...[...'Hi\0'].map((c, i) => c.charCodeAt(0) ^ ((201 + i) & 0xff))]), 175); s.base = 200;
    expect(s.str()).toBe('Hi');
    const n = new UReader(Uint8Array.from([0x06, 0x14, 0x07, 0x62, 0x0a]), 175);
    expect([n.nidx(), n.nidx()]).toEqual([6, 7]);
  });
  it('.sdc / .utc: zlib chunks with their sizes', async () => {
    const { deflateSync } = await import('node:zlib');
    const a = new Uint8Array([0xc1, 0x83, 0x2a, 0x9e, 175, 0, 0, 0]), b = new Uint8Array(300).fill(7);
    const chunk = (d: Uint8Array) => { const z = deflateSync(d), h = new Uint8Array(8); new DataView(h.buffer).setUint32(0, d.length, true); new DataView(h.buffer).setUint32(4, z.length, true); return [...h, ...z]; };
    const file = Uint8Array.from([...chunk(a), ...chunk(b)]);
    expect(isSdc(file)).toBe(true);
    expect(isSdc(a)).toBe(false);
    const out = await unpackSdc(file);
    expect(out.length).toBe(308);
    expect(Array.from(out.subarray(0, 8))).toEqual(Array.from(a));
  });
});

describe('Double Agent multiplayer (v174–275)', () => {
  it('name references carry the hash, names themselves are plain', () => {
    expect([173, 174, 175, 241, 275, 291].map(hashedNames)).toEqual([false, true, true, true, true, false]);
    const n = new UReader(Uint8Array.from([0x0f, 0x14, 0x0d, 0x62, 0x0a]), 241);
    expect([n.nidx(), n.nidx()]).toEqual([15, 13]);
    const r = new UReader(Uint8Array.from([5, ...[...'None\0'].map((c) => c.charCodeAt(0)), 0x10, 0, 7, 0x20]), 241);
    expect(r.name(241)).toBe('None');
  });
});
