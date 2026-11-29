import { describe, expect, it } from 'vitest';
import { makeM3G } from '@gmvjs/test-utils/m3g';
import { readM3G, T } from '../src/m3g';
import { decodeImage2D, m3gModel } from '../src/scene';
import { gallery, identify, parseManifest } from '../src/jar';
import { memFolder } from '@gmvjs/test-utils/folder';

describe('M3G', () => {
  for (const compress of [false, true])
    it(`reads objects of ${compress ? 'a zlib' : 'an uncompressed'} section`, async () => {
      const f = await readM3G(makeM3G({ compress }));
      expect(f.version).toBe('1.0');
      expect(f.authoring).toBe('gmv test');
      expect(f.objects.map((o) => o?.type)).toEqual([undefined, T.Header, T.Image2D, T.Texture2D, T.Appearance, T.VertexArray, T.VertexArray, T.VertexBuffer,
        T.TriangleStripArray, T.Mesh, T.KeyframeSequence, T.AnimationController, T.AnimationTrack, T.Group, T.World]);
    });

  it('builds the scene: delta-decoded, scaled and biased positions, strip triangles, texture, node animation', async () => {
    const m = m3gModel(await readM3G(makeM3G({ compress: true })));
    expect(m.meshes).toHaveLength(1);
    const q = m.meshes[0]!;
    expect(Array.from(q.pos)).toEqual([1, 0, 0, 2, 0, 0, 2, 1, 0, 1, 1, 0]);
    expect(Array.from(q.indices)).toEqual([0, 1, 2, 2, 1, 3]);
    expect(Array.from(q.uv)).toEqual([0, 0, 1, 0, 1, 1, 0, 1]);
    expect(Array.from(q.image!.rgba!.slice(0, 8))).toEqual([255, 0, 0, 255, 0, 255, 0, 255]);
    expect(m.motions).toHaveLength(1);
    const sk = m.skeleton!;
    sk.pose(m.motions[0]!, 0.5, false);
    // the group moved halfway up: the mesh node (child) world translation is (0, 5, 0)
    const meshNode = q.bone[0]!;
    expect(Array.from(sk.skinV[meshNode]!.slice(12, 15)).map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 5, 0]);
  });

  it('decodes palette images', () => {
    const img = decodeImage2D({ type: T.Image2D, index: 1, userID: 0, tracks: [], format: 99, width: 2, height: 1, palette: Uint8Array.from([1, 2, 3, 4, 5, 6]), pixels: Uint8Array.from([1, 0]) });
    expect(Array.from(img!.rgba!)).toEqual([4, 5, 6, 255, 1, 2, 3, 255]);
  });
});

describe('Java ME games', () => {
  it('parses manifest attributes with continuation lines', () => {
    const m = parseManifest('MIDlet-Name: Test Game\r\nMIDlet-Description: a very long\r\n  description\r\nMIDlet-1: Game, /icon.png, Main\r\n');
    expect(m.get('MIDlet-Name')).toBe('Test Game');
    expect(m.get('MIDlet-Description')).toBe('a very long description');
  });

  it('identifies the game, its APIs and M3G files; lines models up', async () => {
    const { archive } = memFolder({
      'meta-inf/manifest.mf': 'MIDlet-Name: Test Game\nMIDlet-Vendor: gmv\nMIDlet-Version: 1.2\nMIDlet-1: Test, /icon.png, Main\nMicroEdition-Profile: MIDP-2.0\n',
      'main.class': 'xxjavax/microedition/m3g/Graphics3Dxx com/nokia/mid/ui',
      'models/a.m3g': makeM3G(), 'b': makeM3G(),
    });
    const g = await identify(archive, new Map([['MIDlet-Version', '1.3']]));
    expect(g).toMatchObject({ name: 'Test Game', vendor: 'gmv', version: '1.3', icon: 'icon.png', profile: 'MIDP-2.0' });
    expect(g.apis).toEqual(['M3G (JSR-184)', 'Nokia UI']);
    expect(g.m3g.sort()).toEqual(['b', 'models/a.m3g']);
    const one = m3gModel(await readM3G(makeM3G()));
    const two = gallery([{ label: 'a', model: one }, { label: 'b', model: m3gModel(await readM3G(makeM3G())) }]);
    expect(two.meshes).toHaveLength(2);
    expect(two.motions.map((x) => x.name)).toEqual(['a · анимация 1', 'b · анимация 1']);
    expect(two.bounds.max[0]! - two.bounds.min[0]!).toBeGreaterThan(2);
  });
});

import { makeBmp8, makeMbac, makeMtra } from '@gmvjs/test-utils/mascot';
import { actionMatrix, mascotBytes, mascotModel, readMascotBmp, readMbac, readMtra, unscramble } from '../src/mascot';

describe('Mascot Capsule', () => {
  for (const version of [3, 4] as const)
    it(`reads MBAC v${version}: vertices, polygons (quads split), bones owning vertex ranges`, () => {
      const f = readMbac(makeMbac(version));
      expect(f.vertices.length).toBe(21);
      expect(f.polys.map((p) => p.idx)).toEqual([[0, 1, 2], [3, 4, 6, 6, 4, 5]]);
      expect(f.polys[1]!.uv).toEqual([0, 0, 16, 0, 0, 16, 0, 16, 16, 0, 16, 16]);
      expect(f.bones.map((b) => [b.count, b.parent, b.m[3]])).toEqual([[3, -1, 0], [4, 0, 100]]);
    });

  it('builds the model: bone space vertices, a texture, action matrices baked into node keys', () => {
    const f = readMbac(makeMbac());
    const tex = { name: 't.bmp', image: readMascotBmp(makeBmp8()) };
    const m = mascotModel(f, { textures: [tex], actions: [{ name: 'a', actions: readMtra(makeMtra()) }] });
    expect(m.meshes).toHaveLength(1);
    expect(m.meshes[0]!.vertexCount).toBe(9);
    const sk = m.skeleton!;
    sk.pose(null, 0, false);
    // bone 1 sits at +100 X
    expect(Array.from(sk.skinV[1]!.slice(12, 15))).toEqual([100, 0, 0]);
    expect(m.motions).toHaveLength(1);
    sk.pose(m.motions[0]!, m.motions[0]!.duration, false);
    // translated by the action to (0, 50, 0) inside the bone: world (100, 50, 0)
    expect(Array.from(sk.skinV[1]!.slice(12, 15)).map(Math.round)).toEqual([100, 50, 0]);
  });

  it('turns the action Z axis to the given direction (rotate) and rolls about it', () => {
    const m = actionMatrix({ type: 5, rotate: { keys: [0], values: [[4096, 0, 0]] } }, 0);
    // new Z axis = +X
    expect([m[2], m[6], m[10]].map((v) => Math.round(v! * 1000) / 1000)).toEqual([1, 0, 0]);
  });

  it('reads 8-bit BMP with index 0 transparent', () => {
    const im = readMascotBmp(makeBmp8());
    expect(Array.from(im.rgba.slice(0, 8))).toEqual([0, 0, 0, 0, 10, 20, 30, 255]);
  });

  it('restores Fishlabs-swapped files', () => {
    const src = makeMbac();
    const scrambled = unscramble(src);
    expect(scrambled[0]).not.toBe(0x4d);
    const back = mascotBytes(scrambled);
    expect(back.scrambled).toBe(true);
    expect(Array.from(back.data)).toEqual(Array.from(src));
    expect(mascotBytes(src).scrambled).toBe(false);
  });
});

import { makeZip } from '@gmvjs/test-utils/zip';
import { catalogHtml, catalogJar, cleanName, groupGames } from '../src/catalog';

describe('catalogue', () => {
  it('cleans uploader tags from names', () => {
    expect(['Wap.SaSiSa.Ru - Transformers', 'Fight Night Round 3 (wap.sasisa.ru)', 'Red Out Racer 3D**MASYAKA**', 'Racing Fever GT [NP]', '3D Bomberman[fixed]By_Mates-xXx'].map(cleanName))
      .toEqual(['Transformers', 'Fight Night Round 3', 'Red Out Racer 3D', 'Racing Fever GT', '3D Bomberman']);
  });

  it('describes a jar and groups copies into one game', async () => {
    const jar = makeZip({ 'META-INF/MANIFEST.MF': 'MIDlet-Name: Cube\nMIDlet-Vendor: Test\nMIDlet-Version: 1.0\n', 'cube.m3g': makeM3G(), 'f.mbac': makeMbac() });
    const a = await catalogJar(jar, 'a/Cube.jar', true), b = await catalogJar(jar, 'b/Cube [NP].jar');
    expect(a).toMatchObject({ name: 'Cube', vendor: 'Test', d3: 'M3G+Mascot', m3g: 1, mbac: 1, readable: 2 });
    expect(a.sha1).toHaveLength(40);
    const games = groupGames([a, b, { ...b, path: 'c.jar', name: 'Cube (wap.sasisa.ru)' }]);
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ name: 'Cube', unique: 1 });
    expect(games[0]!.copies).toHaveLength(3);
    expect(catalogHtml([a, b])).toContain('with 3D: 1');
    expect((await catalogJar(new Uint8Array(10), 'x.jar')).error).toBeTruthy();
  });
});

describe('Fishlabs swap', () => {
  it('swaps back the inner pairs when k passes the middle (114 bytes: k = 64)', () => {
    const src = new Uint8Array(114).map((_, i) => i);
    const s = unscramble(src);
    expect(s[0]).toBe(113);
    expect(s[56]).toBe(56); // i = 56: swapped at 56 and again at 57
    expect(s[49]).toBe(64); // 49 < 114 - 64: swapped once
    expect(Array.from(unscramble(s))).toEqual(Array.from(src));
  });

  it('restores scrambled M3G', async () => {
    const m = makeM3G();
    expect(mascotBytes(unscramble(m))).toMatchObject({ scrambled: true });
    expect(Array.from(mascotBytes(unscramble(m)).data)).toEqual(Array.from(m));
  });
});

import { pickAtlas } from '../src/jar';

describe('atlas guess for placeholder M3G images', () => {
  const size = (p: string) => ({ 'data/textures/ships.png': 300, 'data/textures/stars.png': 900, 'content/3d/cars_jsr.png': 200, 'content/3d/terrain_jsr.png': 500, 'content/3d/skybox_jsr.png': 400 }[p] ?? 10);
  it('picks the largest ordinary texture, or one sharing a word with the model', () => {
    const gof = ['data/textures/ships.png', 'data/textures/stars.png', 'data/textures/space.png', 'data/interface/ship_1.png'];
    expect(pickAtlas('data/3d/pirate_01.m3g', gof, size)).toBe('data/textures/ships.png');
    const bt = ['content/3d/cars_jsr.png', 'content/3d/terrain_jsr.png', 'content/3d/skybox_jsr.png', 'content/3d/shadow.png'];
    expect(pickAtlas('content/3d/agressor.m3g', bt, size)).toBe('content/3d/cars_jsr.png');
    expect(pickAtlas('content/3d/skybox.m3g', bt, size)).toBe('content/3d/skybox_jsr.png');
    expect(pickAtlas('a/x.m3g', ['b/y.png'], size)).toBeNull();
  });
});

import { findM3G } from '../src/m3g';
import { findMascot } from '../src/mascot';
import { loadGame, readRef } from '../src/jar';
import { openZip } from '@gmvjs/core/archives/zip';

describe('models inside game containers', () => {
  const cat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  it('finds M3G files by the header file size', () => {
    const m = makeM3G();
    const pack = cat(new Uint8Array([1, 2, 3, 4]), m, new Uint8Array(7), m);
    expect(findM3G(pack)).toEqual([{ offset: 4, size: m.length }, { offset: 4 + m.length + 7, size: m.length }]);
  });

  it('finds Mascot figures, action tables and 8-bit BMPs that parse', () => {
    const a = makeMbac(), t = makeMtra(), b = makeBmp8();
    const pack = cat(new Uint8Array([0x4d, 0x42, 3, 0, 9, 9]), a, b, t);
    const f = findMascot(pack);
    expect(f.mbac).toEqual([{ offset: 6, size: a.length + b.length }]);
    expect(f.bmp).toEqual([{ offset: 6 + a.length, size: b.length }]);
    expect(f.mtra.map((x) => x.offset)).toEqual([6 + a.length + b.length]);
  });

  it('identifies and loads them from a jar (path#offset:size)', async () => {
    const m = makeM3G(), a = makeMbac();
    const jar = makeZip({ 'META-INF/MANIFEST.MF': 'MIDlet-Name: Pack\n', 'res/1': cat(new Uint8Array(4), m), 'data.bin': cat(new Uint8Array(3), a) });
    const arc = await openZip(new File([jar.slice().buffer], 'p.jar'));
    const g = await identify(arc);
    expect(g.m3g).toEqual([`res/1#4:${m.length}`]);
    expect(g.mbac).toEqual([`data.bin#3:${a.length}`]);
    expect(g.embedded).toBe(2);
    expect(Array.from((await readRef(arc, g.m3g[0]!))!)).toEqual(Array.from(m));
    const model = await loadGame(arc, 'p.jar');
    expect(model.meshes.length).toBeGreaterThan(1);
  });
});

import { looksZUp } from '../src/jar';

describe('Z-up scenes', () => {
  const box = (dx: number, dy: number, dz: number, faces: 'z' | 'side' = 'side') => {
    // two triangles facing ±Z, or two equal walls facing ±X and ±Z (a body seen from the side and the front)
    const pos = faces === 'z' ? new Float32Array([0, 0, 0, dx, 0, 0, 0, dy, 0, dx, dy, 0]) : new Float32Array([0, 0, 0, 0, dy, 0, 0, 0, dz, 0, 0, 0, dz, 0, 0, 0, dy, 0]);
    return { bounds: { min: [0, 0, 0], max: [dx, dy, dz] }, meshes: [{ pos, indices: Uint16Array.from(faces === 'z' ? [0, 1, 2, 1, 3, 2] : [0, 1, 2, 3, 4, 5]) }] } as never;
  };
  it('turns flat tracks and Z-facing models, leaves characters and floors', () => {
    expect(looksZUp(box(2368, 3214, 470))).toBe(true); // track: flat along Z
    expect(looksZUp(box(136, 335, 93, 'z'))).toBe(true); // car modelled Z-up
    expect(looksZUp(box(440, 792, 326))).toBe(false); // character, Y tallest, side normals
    expect(looksZUp(box(1000, 20, 1000))).toBe(false); // Y-up floor
  });

  it('gallery turns Z-up parts in their root node', async () => {
    const one = m3gModel(await readM3G(makeM3G()));
    const b = one.bounds;
    const g = gallery([{ label: 'a', model: { ...one, defaultZUp: true } }, { label: 'b', model: one }]);
    expect((g.skeleton as unknown as { nodes: Array<{ local: number[] }> }).nodes[0]!.local.slice(0, 12)).toEqual([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0]);
    expect(g.defaultZUp).toBe(false);
    expect(b.max[2]! - b.min[2]!).toBeGreaterThanOrEqual(0);
  });
});

import { findGlMeshes, readGlMesh, readGlPack } from '../src/gameloft';

describe('Gameloft engine packs (Asphalt 3)', () => {
  // quad: 4 vertices int8, uv uint8, one strip of 4
  const mesh = Uint8Array.from([4, 0, 0, /* x y z u v */ 0, 0, 0, 0, 0, 10, 0, 0, 20, 0, 0, 10, 0, 0, 20, 10, 10, 0, 20, 20, /* strips */ 1, 0, 4, /* indices */ 4, 0, 0, 1, 2, 3]);
  const pack = (...entries: Uint8Array[]) => {
    const n = entries.length + 1, head = new Uint8Array(2 + 4 * n), dv = new DataView(head.buffer);
    dv.setUint16(0, n, true);
    let o = 0;
    entries.forEach((e, i) => { dv.setUint32(2 + 4 * i, o, true); o += e.length; });
    dv.setUint32(2 + 4 * entries.length, o, true);
    const out = new Uint8Array(head.length + o); out.set(head); let p = head.length; for (const e of entries) { out.set(e, p); p += e.length; }
    return out;
  };
  it('reads a pack and its meshes (x and z negated, strips to triangles)', () => {
    const p = pack(new Uint8Array(0), mesh, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(readGlPack(p)!.map((e) => e.size)).toEqual([0, mesh.length, 8]);
    const found = findGlMeshes(p);
    expect(found).toHaveLength(1);
    const m = readGlMesh(p.subarray(found[0]!.offset, found[0]!.offset + found[0]!.size))!;
    expect(Array.from(m.pos.slice(3, 6)).map((x) => x + 0)).toEqual([-10, 0, 0]);
    expect(m.indices).toEqual([0, 1, 2, 2, 1, 3]);
    expect(m.uv[2]).toBeCloseTo(20 / 256);
    expect(readGlMesh(mesh.subarray(0, mesh.length - 1))).toBeNull();
  });
});

import { makeASprite, makeTableClass } from '@gmvjs/test-utils/gameloft';
import { aspriteImage, readASprite } from '../src/asprite';
import { classStatics } from '../src/classfile';
import { glResource, glTextureTable } from '../src/gameloft';

describe('Gameloft sprites and class tables', () => {
  it('decodes an ASprite frame (palette 8888, I256RLE), with or without the length in front', () => {
    for (const pre of [false, true]) {
      const im = aspriteImage(readASprite(makeASprite(pre)))!;
      expect([im.width, im.height]).toEqual([2, 2]);
      expect(Array.from(im.rgba!.slice(0, 8))).toEqual([0, 0, 0, 0, 0x10, 0x20, 0x30, 255]);
    }
    expect(glResource(Uint8Array.from([2, 0, 7, 8]))).toEqual(Uint8Array.from([7, 8]));
  });

  it('reads static constant arrays from <clinit> and links meshes to textures', () => {
    const st = classStatics(makeTableClass());
    expect(st.get('n')).toEqual(['car', 'house']);
    expect(st.get('t')).toEqual([[1], null, [0]]);
    const has = new Set(['res/car.tex', 'res/house.png']);
    expect([...glTextureTable([st], (p) => has.has(p), [0, 2])]).toEqual([[0, 'res/house.png'], [2, 'res/car.tex']]);
  });
});

import { lzmaDecode } from '../src/lzma';
import { isGlLzma, isLzmaAlone, readDogMesh, readGlPack32, readKoMesh } from '../src/gameloft';

describe('Gameloft 2007–2008 engines', () => {
  const hex = '5d00000100ffffffffffffffff00239849a66a1d7ea8d6c4ac3672b008a4f473a5a42ff5f0e1a0b398495f773579fc5ce5d4f035883c4bde7b710dc9ccb8c8e1fbdb6a613b14bd6749503c448026766e2ee2d9fe6e48f2a1c5e9ffff3b2c0000';
  const plain = new Uint8Array([...new TextEncoder().encode('Gameloft '.repeat(20)), ...Array.from({ length: 64 }, (_, i) => i)]);
  const stream = Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
  new DataView(stream.buffer).setUint32(5, plain.length, true); new DataView(stream.buffer).setUint32(9, 0, true);

  it('decodes LZMA-alone streams, raw or with the u32 size in front', () => {
    expect(isLzmaAlone(stream)).toBe(true);
    expect(Array.from(lzmaDecode(stream))).toEqual(Array.from(plain));
    const wrapped = new Uint8Array(stream.length + 4); new DataView(wrapped.buffer).setUint32(0, stream.length, true); wrapped.set(stream, 4);
    expect(isGlLzma(wrapped)).toBe(true);
    expect(Array.from(lzmaDecode(wrapped, 4))).toEqual(Array.from(plain));
  });

  it('reads K.O. Fighters meshes (floats: offset and scale)', () => {
    const b = new ArrayBuffer(2 + 16 + 2 + 3 * 6 + 16 + 2 + 3 * 4 + 2 + 3 * 2 + 2 + 2), v = new DataView(b);
    let p = 0;
    const u16 = (x: number) => { v.setUint16(p, x, true); p += 2; }, s16 = (x: number) => { v.setInt16(p, x, true); p += 2; }, f = (x: number) => { v.setFloat32(p, x, true); p += 4; };
    u16(7); f(1); f(2); f(3); f(0.5); u16(3); for (const c of [0, 0, 0, 2, 0, 0, 0, 2, 4]) s16(c);
    f(0); f(0); f(0); f(0.25); u16(3); for (const c of [0, 0, 4, 0, 0, 4]) s16(c);
    u16(3); u16(0); u16(1); u16(2); u16(1); u16(3);
    const m = readKoMesh(new Uint8Array(b))!;
    expect(m.texture).toBe(7);
    // (x·s + ox, z·s + oz, −(y·s + oy))
    expect(Array.from(m.pos.slice(6, 9))).toEqual([1, 5, -3]);
    expect(m.uv[2]).toBe(1);
    expect(m.indices).toEqual([0, 1, 2]);
  });

  it('reads DogZ packs (u32 end offsets) and meshes', () => {
    const mesh = new ArrayBuffer(16 + 3 * 10 + 3 * 2), v = new DataView(mesh);
    v.setUint16(0, 1, true); v.setUint32(8, 5, true); v.setUint16(12, 3, true); v.setUint16(14, 3, true);
    [0, 0, 0, 256, 0, 0, 0, 256, 0].forEach((x, i) => v.setInt16(16 + i * 2, x, true));
    [0, 0, 256, 0, 0, 256].forEach((x, i) => v.setInt16(34 + i * 2, x, true));
    [0, 1, 2].forEach((x, i) => v.setUint16(46 + i * 2, x, true));
    const m = readDogMesh(new Uint8Array(mesh))!;
    expect(m.texture).toBe(5);
    expect(Array.from(m.pos.slice(3, 6))).toEqual([1, 0, 0]);
    expect(Array.from(m.uv.slice(0, 2))).toEqual([0, 1]);
    const pack = new Uint8Array(12 + mesh.byteLength); const pv = new DataView(pack.buffer);
    pv.setUint32(0, 2, true); pv.setUint32(4, 0, true); pv.setUint32(8, mesh.byteLength, true); pack.set(new Uint8Array(mesh), 12);
    expect(readGlPack32(pack)).toEqual([{ offset: 12, size: 0 }, { offset: 12, size: mesh.byteLength }]);
  });
});

import { isHeadlessM3G } from '../src/m3g';
import { swap40 } from '../src/mascot';
import { read3ds, readMd2 } from '../src/formats';

describe('other vendors', () => {
  it('restores HeroCraft files (pairs swapped in the first 40 bytes) and Qplaze M3G without the identifier', () => {
    const m = makeM3G();
    expect(mascotBytes(swap40(m))).toMatchObject({ scrambled: true });
    expect(Array.from(mascotBytes(swap40(m)).data)).toEqual(Array.from(m));
    expect(isHeadlessM3G(m.subarray(12))).toBe(true);
    expect(isHeadlessM3G(m)).toBe(false);
  });

  it('reads 3DS objects with their texture file', () => {
    const chunks: number[] = [];
    const chunk = (id: number, body: number[]) => { const len = body.length + 6; return [id & 255, id >> 8, len & 255, (len >> 8) & 255, (len >> 16) & 255, 0, ...body]; };
    const str = (s: string) => [...Array.from(s, (c) => c.charCodeAt(0)), 0];
    const f32 = (x: number) => Array.from(new Uint8Array(new Float32Array([x]).buffer));
    const u16 = (x: number) => [x & 255, x >> 8];
    const verts = chunk(0x4110, [...u16(3), ...[0, 0, 0, 1, 0, 0, 0, 1, 0].flatMap(f32)]);
    const uvs = chunk(0x4140, [...u16(3), ...[0, 0, 1, 0, 0, 1].flatMap(f32)]);
    const faces = chunk(0x4120, [...u16(1), ...u16(0), ...u16(1), ...u16(2), ...u16(0), ...chunk(0x4130, [...str('grass'), ...u16(1), ...u16(0)])]);
    const obj = chunk(0x4000, [...str('hole1'), ...chunk(0x4100, [...verts, ...uvs, ...faces])]);
    const mat = chunk(0xafff, [...chunk(0xa000, str('grass')), ...chunk(0xa200, chunk(0xa300, str('GRASS.BMP')))]);
    chunks.push(...chunk(0x4d4d, chunk(0x3d3d, [...mat, ...obj])));
    const [m] = read3ds(Uint8Array.from(chunks));
    expect(m).toMatchObject({ name: 'hole1', texture: 'GRASS.BMP', indices: [0, 1, 2] });
    expect(Array.from(m!.uv!.slice(4, 6))).toEqual([0, 0]);
  });

  it('reads the first frame of an MD2', () => {
    const b = new ArrayBuffer(68 + 4 + 12 + 40 + 3 * 4 + 64), dv = new DataView(b), u8 = new Uint8Array(b);
    const head = [0x32504449, 8, 8, 8, 40 + 12, 1, 3, 3, 1, 0, 0, 68, 72, 84, 96, 0, 0];
    head.forEach((v, i) => dv.setInt32(i * 4, v, true));
    // skin at 68 is 64 bytes in MD2, kept short here: ofsSkins=68, st at 72 (3×4), tris at 84 (12), frames at 96
    u8.set([115, 107, 0, 0], 68);
    [0, 0, 8, 0, 0, 8].forEach((v, i) => dv.setInt16(72 + i * 2, v, true));
    [0, 1, 2, 0, 1, 2].forEach((v, i) => dv.setUint16(84 + i * 2, v, true));
    [1, 1, 1, 0, 0, 0].forEach((v, i) => dv.setFloat32(96 + i * 4, v, true));
    u8.set([0, 0, 0, 0, 4, 0, 0, 0, 0, 4, 0, 0], 96 + 40);
    const m = readMd2(u8);
    expect(m.indices).toEqual([0, 1, 2]);
    expect(m.texture).toBe('sk');
    // corners 0, 2, 1: vertex 2 = (0, 4, 0) in Quake → (0, 0, −4)
    expect(Array.from(m.pos.slice(3, 6)).map((x) => x + 0)).toEqual([0, 0, -4]);
  });
});

import { sheetModel } from '../src/sheet';
import { findPngs, pictureBytes, spriteItems } from '../src/twod';

describe('2D sheet', () => {
  const img = (w: number, h: number) => ({ width: w, height: h, rgba: new Uint8Array(w * h * 4).fill(255) });
  it('lays images out as quads (1 px = 1 unit, Y up) and plays an animation alone, enlarged', () => {
    const m = sheetModel([
      { label: 'still', frames: [{ image: img(10, 20), x: 0, y: 0, time: 1 }] },
      { label: 'run', motion: 'run', frames: [{ image: img(4, 4), x: 0, y: 0, time: 0.5 }, { image: img(4, 4), x: 2, y: 0, time: 0.5 }] },
    ]);
    expect(m.view2d).toBe(true);
    expect(m.meshes).toHaveLength(3);
    expect(m.motions.map((x) => x.name)).toEqual(['run']);
    const still = m.meshes[0]!;
    expect(Array.from(still.pos.slice(0, 6))).toEqual([0, -0, 0, 10, -0, 0]);
    expect(still.pos[7]).toBe(-20);
    // second frame hidden at rest
    const f2 = m.meshes[2]!;
    expect(f2.pos[0]).toBe(f2.pos[3]);
    m.animate!(m.motions[0]!, 0.7, true);
    expect(still.pos[0]).toBe(still.pos[3]); // others hidden
    expect(f2.pos[3]! - f2.pos[0]!).toBeGreaterThan(4); // enlarged
    m.animate!(null, 0, true);
    expect(still.pos[3]).toBe(10);
  });

  it('turns sprites into items and finds pictures', () => {
    const items = spriteItems(readASprite(makeASprite()), 's');
    expect(items).toHaveLength(1);
    expect(items[0]!.frames[0]!.image.width).toBe(2);
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 1, 2, 3, 4]);
    expect(findPngs(Uint8Array.from([7, 7, ...png, 9]))).toEqual([{ offset: 2, size: 20 }]);
    // Qplaze: PNG without its signature
    expect(pictureBytes(Uint8Array.from([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, ...new Array(17).fill(0)]))!.subarray(0, 8)).toEqual(png.subarray(0, 8));
  });
});

import { moduleSheet, pieces } from '../src/twod';

describe('2D pieces', () => {
  it('splits packs into entries and draws tile sets of modules', () => {
    const sp = makeASprite();
    const pack = new Uint8Array(2 + 8 + sp.length); const dv = new DataView(pack.buffer);
    dv.setUint16(0, 2, true); dv.setUint32(2, 0, true); dv.setUint32(6, sp.length, true); pack.set(sp, 10);
    expect(pieces(pack).map((x) => x.length)).toEqual([sp.length]);
    const tiles = moduleSheet(readASprite(sp))!;
    expect([tiles.width, tiles.height]).toEqual([3, 2]);
  });
});
