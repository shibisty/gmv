import { describe, expect, it } from 'vitest';
import { bc6hBlock, kv3, makeNmClip, makeNmGraph, makeNmSkel, makeEntities, makeLitWorld, makeNode, makeVmat, makeVmdl, makeVtex, makeVtexRaw, makeWorld, meshoptIndices, meshoptVertices, resource } from '@gmvjs/test-utils/source2';
import { decodeBC6H } from '@gmvjs/core/images/bc6h';
import { readKV3 } from '../src/kv3';
import { decodeIndexBuffer, decodeVertexBuffer } from '../src/meshopt';
import { readResource } from '../src/resource';
import { decodeVtex } from '../src/texture';
import { loadVmap, loadVmdl } from '../src/map';
import { source2Engine } from '../src/index';
import type { LoadContext } from '@gmvjs/core/plugin';

const file = (name: string, u8: Uint8Array, path = name) => ({ name, path, size: u8.length, arrayBuffer: async () => u8.slice().buffer }) as never;
const ctxOf = (files: Record<string, Uint8Array>): LoadContext => ({
  files: [], archives: [], sibling: async () => null,
  readPath: async (p) => files[p.toLowerCase()] ?? null,
});
const quad = (z: number) => [
  { pos: [0, 0, z], uv: [0, 0] }, { pos: [64, 0, z], uv: [1, 0] }, { pos: [64, 64, z], uv: [1, 1] }, { pos: [0, 64, z], uv: [0, 1] },
] as Array<{ pos: [number, number, number]; uv: [number, number] }>;

describe('Source 2: KV3, meshopt, resources', () => {
  it('reads binary KV3 v5: objects, arrays, typed arrays, strings, numbers', () => {
    const v = readKV3(kv3({ a: 1, b: 'x', c: [true, false, null], d: new Float32Array([1.5, -2]), e: { f: 0.25, g: -7 } })) as Record<string, unknown>;
    expect(v.a).toBe(1);
    expect(v.b).toBe('x');
    expect(v.c).toEqual([true, false, null]);
    expect(Array.from(v.d as Float32Array)).toEqual([1.5, -2]);
    expect(v.e).toEqual({ f: 0.25, g: -7 });
  });

  it('decodes meshopt vertex and index buffers', () => {
    const data = new Uint8Array(40 * 8).map((_, i) => (i * 37 + (i >> 3)) & 255);
    expect(Array.from(decodeVertexBuffer(40, 8, meshoptVertices(data, 40, 8)))).toEqual(Array.from(data));
    const idx = [0, 1, 2, 2, 3, 0, 5, 4, 300, 1000, 7, 6];
    expect(Array.from(decodeIndexBuffer(idx.length, 4, meshoptIndices(idx)))).toEqual(idx);
  });

  it('reads the block table and external references', () => {
    const r = readResource(resource([['DATA', kv3({ x: 3 })]], ['materials/a.vmat', 'materials/b.vtex']));
    expect(r.blocks.map((b) => b.type)).toEqual(['RERL', 'DATA']);
    expect(r.refs).toEqual(['materials/a.vmat', 'materials/b.vtex']);
    expect(r.kv()).toEqual({ x: 3 });
  });

  it('decodes an RGBA vtex', () => {
    const t = decodeVtex(makeVtex(4, 2, [10, 20, 30, 255]));
    expect([t.width, t.height]).toEqual([4, 2]);
    expect(Array.from(t.rgba!.slice(4, 8))).toEqual([10, 20, 30, 255]);
  });
});

describe('Source 2: models and maps', () => {
  const box = makeVmdl('models/box.vmdl', [...quad(0), ...quad(32)], [
    { material: 'materials/wall.vmat', indices: [0, 1, 2, 0, 2, 3] },
    { material: 'materials/tools/toolsclip.vmat', indices: [4, 5, 6, 4, 6, 7] },
  ]);
  const files: Record<string, Uint8Array> = {
    'models/box.vmdl_c': box,
    'materials/wall.vmat_c': makeVmat('materials/wall.vmat', 'materials/wall_color.vtex', 'csgo_complex.vfx', { F_ALPHA_TEST: 1 }),
    'materials/wall_color.vtex_c': makeVtex(2, 2, [200, 100, 50, 255]),
    'maps/test/world.vwrld_c': makeWorld('maps/test/worldnodes/n0', 'maps/test/entities/default_ents.vents'),
    'maps/test/worldnodes/n0.vwnod_c': makeNode(
      [{ model: 'models/box.vmdl', transform: [1, 0, 0, 100, 0, 1, 0, 0, 0, 0, 1, 0] }],
      [{ model: 'models/box.vmdl', fragments: [{ draw: 0, transform: [1, 0, 0, 0, 0, 1, 0, 500, 0, 0, 1, 0] }, { draw: 1 }] }],
    ),
    'maps/test/entities/default_ents.vents_c': makeEntities([
      { classname: 'prop_dynamic', model: 'models/box.vmdl', origin: new Float32Array([0, 0, 1000]), angles: new Float32Array([0, 90, 0]) },
      { classname: 'trigger_multiple', model: 'models/box.vmdl', origin: new Float32Array([0, 0, 0]) },
    ]),
  };

  it('loads a model: draw calls, meshopt buffers, material color texture, tools hidden', async () => {
    const m = await loadVmdl(file('box.vmdl_c', box), ctxOf(files));
    expect(m.meshes).toHaveLength(2);
    const [wall, clip] = m.meshes;
    expect(wall!.vertexCount).toBe(4);
    expect(Array.from(wall!.pos.slice(3, 6))).toEqual([64, 0, 0]);
    expect(Array.from(wall!.uv.slice(4, 6))).toEqual([1, 1]);
    expect(wall!.alphaTest).toBe(true);
    expect(wall!.materialPaths![0]).toBe('materials/wall_color.vtex_c');
    expect(clip!.defaultHidden).toBe(true);
    expect(Array.from(clip!.pos.slice(0, 3))).toEqual([0, 0, 32]);
  });

  it('loads a map: scene objects, aggregate fragments with transforms, entities with models', async () => {
    const world = files['maps/test/world.vwrld_c']!;
    const m = await loadVmap(file('world.vwrld_c', world, 'maps/test/world.vwrld_c'), ctxOf(files));
    expect(m.meshes).toHaveLength(1); // tools geometry is dropped, all wall instances share one mesh
    expect(m.instances!.placements.map((p) => p.group)).toEqual(['world', 'world', 'prop_dynamic']);
    const xs = new Set<number>(), ys = new Set<number>(), zs = new Set<number>();
    const pos = m.meshes[0]!.pos;
    for (let i = 0; i < pos.length; i += 3) { xs.add(Math.round(pos[i]!)); ys.add(Math.round(pos[i + 1]!)); zs.add(Math.round(pos[i + 2]!)); }
    expect(xs.has(164)).toBe(true); // scene object moved by +100 in X
    expect(ys.has(564)).toBe(true); // fragment moved by +500 in Y
    expect(zs.has(1000)).toBe(true); // entity origin
    expect(xs.has(-64)).toBe(true); // yaw 90°: X → Y, Y → -X
  });

  it('reads the older layout: binary MBUF buffers and snake_case CTRL keys', async () => {
    const old = makeVmdl('models/old.vmdl', quad(5), [{ material: 'materials/wall.vmat', indices: [0, 1, 2, 0, 2, 3] }], { binaryBuffers: true });
    const m = await loadVmdl(file('old.vmdl_c', old), ctxOf(files));
    expect(m.meshes).toHaveLength(1);
    expect(Array.from(m.meshes[0]!.pos.slice(6, 9))).toEqual([64, 64, 5]);
    expect(Array.from(m.meshes[0]!.indices)).toEqual([0, 1, 2, 0, 2, 3]);
  });

  it('resolves the color texture through the material and decodes it with the vtex_c codec', async () => {
    const fmt = source2Engine.formats!.find((f) => f.id === 'source2-vmdl')!;
    const entry = (p: string) => (files[p] ? [{ fileOf: () => ({ name: p.split('/').pop()!, path: p, arrayBuffer: async () => files[p]!.slice().buffer }), read: async () => files[p]! }, p] : null);
    const lib = { findEntry: (p: string) => entry(p) } as never;
    const src = await fmt.resolveTexture!({ materialPaths: ['materials/wall.vmat_c'] } as never, {} as never, lib);
    expect(src!.name).toBe('wall_color.vtex_c');
    const codec = source2Engine.codecs!.find((c) => c.id === 'vtex_c')!;
    const img = await codec.decode(await src!.arrayBuffer(), src!.name);
    expect(Array.from(img.rgba!.slice(0, 4))).toEqual([200, 100, 50, 255]);
  });

  it('bakes the lightmap: irradiance (BC6H) + the sun by N·L; parts without lightmap coordinates use the palette', async () => {
    const lit = makeVmdl('models/floor.vmdl', [
      { pos: [0, 0, 0], uv: [0, 0], lm: [0, 0] }, { pos: [64, 0, 0], uv: [1, 0], lm: [1, 0] }, { pos: [64, 64, 0], uv: [1, 1], lm: [1, 1] }, { pos: [0, 64, 0], uv: [0, 1], lm: [0, 1] },
    ], [{ material: 'materials/wall.vmat', indices: [0, 1, 2, 0, 2, 3] }]);
    const lf: Record<string, Uint8Array> = {
      ...files,
      'models/floor.vmdl_c': lit,
      'maps/lit/world.vwrld_c': makeLitWorld('maps/lit/worldnodes/n0', 'maps/lit/entities/default_ents.vents', ['maps/lit/lightmaps/irradiance.vtex']),
      'maps/lit/lightmaps/irradiance.vtex_c': makeVtexRaw(4, 4, 19, bc6hBlock([0, 0, 0], [0, 0, 0], new Array(16).fill(0))),
      'maps/lit/worldnodes/n0.vwnod_c': makeNode([
        { model: 'models/floor.vmdl', transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] },
        { model: 'models/box.vmdl', transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 100] },
      ]),
      'maps/lit/entities/default_ents.vents_c': makeEntities([{ classname: 'light_environment', angles: new Float32Array([90, 0, 0]), color: new Float32Array([255, 255, 255]), brightness: 1 }]),
    };
    const m = await loadVmap(file('world.vwrld_c', lf['maps/lit/world.vwrld_c']!, 'maps/lit/world.vwrld_c'), ctxOf(lf));
    expect(m.lightmap).toMatchObject({ width: 4, height: 8, rgb: true, scale: 2 });
    const sunlit = Math.round(127.5 * Math.pow(0.55, 1 / 2.2));
    expect(m.lightmap!.data[(1 * 4 + 1) * 3]).toBe(sunlit); // floor texel: no irradiance, the sun from straight above
    const mesh = m.meshes[0]!;
    expect(mesh.uv2).toBeTruthy();
    for (const v of mesh.uv2!) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    // the box (no lightmap coordinates) samples the palette rows below the lightmap
    expect(Array.from(mesh.uv2!).some((v, i) => i % 2 === 1 && v > 0.5)).toBe(true);
  });
});

describe('BC6H', () => {
  it('decodes a mode 11 block: unquantized endpoints, interpolation, half floats', () => {
    const out = decodeBC6H(bc6hBlock([512, 256, 0], [1023, 1023, 1023], [0, 15, ...new Array(14).fill(0)]), 0, 4, 4);
    const unq = (x: number) => (x === 0 ? 0 : x === 1023 ? 0xffff : ((x << 15) + 0x4000) >> 9);
    const toHalf = (h: number) => { const e = h >> 10, mm = h & 1023; return e === 0 ? mm * 2 ** -24 : (1 + mm / 1024) * 2 ** (e - 15); };
    expect(out[0]).toBeCloseTo(toHalf((unq(512) * 31) >> 6), 6);
    expect(out[1]).toBeCloseTo(toHalf((unq(256) * 31) >> 6), 6);
    expect(out[2]).toBe(0);
    expect(out[3]).toBe(65504); // index 15 → e1, the largest half
  });
});

describe('Source 2: skeletons and AnimGraph 2 clips', () => {
  const h = Math.SQRT1_2;
  const verts = [
    { pos: [0, 0, 0], uv: [0, 0], bone: 0 }, { pos: [10, 0, 0], uv: [1, 0], bone: 0 }, { pos: [0, 0, 10], uv: [0, 1], bone: 1 },
  ] as Array<{ pos: [number, number, number]; uv: [number, number]; bone: number }>;
  const files: Record<string, Uint8Array> = {
    'models/arm.vmdl_c': makeVmdl('models/arm.vmdl', verts, [{ material: 'materials/none.vmat', indices: [0, 1, 2] }], {
      bones: [{ name: 'root', parent: -1, pos: [0, 0, 0], rot: [0, 0, 0, 1] }, { name: 'tip', parent: 0, pos: [0, 0, 10], rot: [0, 0, 0, 1] }],
      refs: ['animation/graphs/arm.vnmgraph'],
    }),
    'animation/graphs/arm.vnmgraph_c': makeNmGraph(['animation/anims/arm/bend.vnmclip', 'animation/graphs/arm_sub.vnmgraph', 'animation/skeletons/arm.vnmskel']),
    'animation/graphs/arm_sub.vnmgraph_c': makeNmGraph(['animation/anims/arm/wave.vnmclip']),
    'animation/skeletons/arm.vnmskel_c': makeNmSkel(['root', 'tip'], [-1, 0]),
    // root turns 90° about Z over two frames; tip keeps its constant rotation and the reference offset
    'animation/anims/arm/bend.vnmclip_c': makeNmClip('animation/skeletons/arm.vnmskel', 2, 1, [
      { rot: [[0, 0, 0, 1], [0, 0, h, h]] },
      { constRot: [0, 0, 0, 1], pos: [0, 0, 10] },
    ]),
  };
  it('builds the skeleton, skins by remapped blend indices and lists clips from the graphs', async () => {
    const m = await loadVmdl(file('arm.vmdl_c', files['models/arm.vmdl_c']!), ctxOf(files));
    expect(m.skeleton!.n).toBe(2);
    expect(m.meshes[0]!.skinned).toBe(true);
    expect(Array.from(m.meshes[0]!.bone.filter((_, i) => i % 4 === 0))).toEqual([0, 0, 1]);
    expect(m.motions.map((x) => x.name)).toEqual(['arm/bend', 'arm/wave']);
    const bend = await m.motions[0]!.load!();
    expect(bend.kind).toBe('node');
    if (bend.kind !== 'node') return;
    expect(bend.duration).toBeCloseTo(1, 5);
    const q = bend.chan.get(0)!.rot![1]![1]; // [w, x, y, z]
    expect(q[0]).toBeCloseTo(h, 3);
    expect(q[3]).toBeCloseTo(h, 3);
    expect(Array.from(bend.chan.get(1)!.pos![0]![1])).toEqual([0, 0, 10]);
    // posed at the end: the tip bone (child of the turned root) keeps its offset up the Z axis
    m.skeleton!.pose(bend, 1, false);
    expect(m.skeleton!.worldV[1]![14]).toBeCloseTo(10, 3);
    expect(m.skeleton!.worldV[0]![1]).toBeCloseTo(1, 3); // root X axis now points along +Y
    await expect(m.motions[1]!.load!()).rejects.toThrow(/wave/);
  });
});
