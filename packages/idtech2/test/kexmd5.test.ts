import { describe, expect, it } from 'vitest';
import { memFolder } from '@gmvjs/test-utils/folder';
import { MD5ANIM, MD5MESH, makeMd2, makeQuakeMdl } from '@gmvjs/test-utils/fixtures';
import { idtech2Engine } from '../src/index';
import { isKexMd5, loadKexMd5 } from '../src/kexmd5';

const KEX = MD5MESH.replace('MD5Version 10', 'MD5Version 10 // Parameters used during export: Reorient: False; Scale: 10.0');
const enc = (s: string) => new TextEncoder().encode(s);

describe('rerelease (KEX) MD5', () => {
  it('is told apart from Doom 3 MD5 by the exporter header', () => {
    expect(isKexMd5(KEX)).toBe(true);
    expect(isKexMd5(MD5MESH)).toBe(false);
    const fmt = idtech2Engine.formats!.find((f) => f.id === 'kex-md5')!;
    expect(fmt.sniff!(enc(KEX), 'tris.md5mesh')).toBe(2);
    expect(fmt.sniff!(enc(MD5MESH), 'tris.md5mesh')).toBe(0);
  });

  it('Quake II: sequences from the MD2 frame names, the md5/ png skin, .md5scale hides joints', async () => {
    const { ctx, file } = memFolder({
      'models/test/tris.md2': new Uint8Array(makeMd2()), // frames stand01, stand02
      'models/test/md5/tris.md5mesh': KEX,
      'models/test/md5/tris.md5anim': MD5ANIM,
      'models/test/md5/tris.md5scale': '{ "b1": { "1": 0 } }',
      'models/test/md5/skin.png': new Uint8Array([1]),
    });
    const m = await loadKexMd5(file('models/test/md5/tris.md5mesh'), ctx);
    expect(m.meshes[0]!.texture).toBe('models/test/md5/skin.png');
    expect(m.motions.map((x) => x.name)).toEqual(['stand']);
    const mo = m.motions[0]! as { tps: number; duration: number; chan: Map<number, { scl: Array<[number, number[]]> | null }> };
    expect(mo.tps).toBe(10);
    expect(mo.duration).toBeCloseTo(0.2);
    expect(mo.chan.get(1)!.scl).toEqual([[0, [1, 1, 1]], [1, [0, 0, 0]]]);
    expect(mo.chan.get(0)!.scl).toBeNull();
  });

  it('Quake: the <name>_00_00.lmp skin; a frame count mismatch keeps one animation', async () => {
    const { ctx, file } = memFolder({
      'progs/test_00_00.lmp': new Uint8Array([3, 0, 0, 0, 1, 0, 0, 0, 0, 1, 2]),
      'progs/test.mdl': new Uint8Array(makeQuakeMdl()), // one frame
      'progs/test.md5mesh': KEX,
      'progs/test.md5anim': MD5ANIM, // two frames
    });
    const m = await loadKexMd5(file('progs/test.md5mesh'), ctx);
    expect(m.meshes[0]!.image?.width).toBe(3);
    expect(m.motions).toHaveLength(1);
    expect(m.motions[0]!.name).toBe('test');
    // no classic model (an ammo box): the skin all the same
    const { ctx: c2, file: f2 } = memFolder({ 'progs/box.md5mesh': KEX, 'progs/box_00_00.lmp': new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0, 7]) });
    expect((await loadKexMd5(f2('progs/box.md5mesh'), c2)).meshes[0]!.image?.width).toBe(1);
  });
});

describe('Quake sprites', () => {
  const i32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  const f32 = (v: number) => Array.from(new Uint8Array(new Float32Array([v]).buffer));
  it('reads IDSP v1: single and group frames, index 255 transparent, palette colours', async () => {
    const frame = (w: number, h: number, px: number[]) => [...i32(-w / 2), ...i32(h / 2), ...i32(w), ...i32(h), ...px];
    const spr = new Uint8Array([
      ...[73, 68, 83, 80], ...i32(1), ...i32(0), ...f32(8), ...i32(2), ...i32(2), ...i32(2), ...f32(0), ...i32(0),
      ...i32(0), ...frame(2, 1, [1, 255]),
      ...i32(1), ...i32(2), ...f32(0.2), ...f32(0.5), ...frame(1, 1, [2]), ...frame(1, 1, [3]),
    ]);
    const pal = new Uint8Array(768); pal.set([10, 20, 30], 3);
    const { memFolder: mf } = await import('@gmvjs/test-utils/folder');
    const { ctx, file } = mf({ 'progs/s_test.spr': spr, 'gfx/palette.lmp': pal });
    const { loadSprite } = await import('../src/sprite');
    const m = await loadSprite(file('progs/s_test.spr'), ctx);
    expect(m.view2d).toBe(true);
    expect(m.meshes).toHaveLength(3);
    expect(Array.from(m.meshes[0]!.image!.rgba!)).toEqual([10, 20, 30, 255, 0, 0, 0, 0]);
    expect(m.motions[0]!.duration).toBeCloseTo(0.6); // 0.1 + 0.2 + 0.3
    m.animate!(m.motions[0]!, 0.35, true); // the third frame, moved to the first frame's place
    expect(m.meshes[2]!.pos[0]).toBe(0);
    expect(m.meshes[0]!.pos.every((v) => v === 0)).toBe(true);
  });
  it('reads IDS2: frames are .pcx paths', async () => {
    const name = (s: string) => [...s].map((c) => c.charCodeAt(0)).concat(new Array(64 - s.length).fill(0));
    const sp2 = new Uint8Array([...[73, 68, 83, 50], ...i32(2), ...i32(1), ...i32(32), ...i32(16), ...i32(16), ...i32(8), ...name('sprites/s_bfg1_1.pcx')]);
    const { memFolder: mf } = await import('@gmvjs/test-utils/folder');
    const { ctx, file } = mf({ 'sprites/s_bfg1.sp2': sp2 });
    const m = await (await import('../src/sprite')).loadSprite(file('sprites/s_bfg1.sp2'), ctx);
    expect(m.meshes[0]!.texture).toBe('sprites/s_bfg1_1.pcx');
    expect(Array.from(m.meshes[0]!.pos.slice(0, 3))).toEqual([0, 8, 0]);
  });
});

describe('Quake II sky cube', () => {
  it('six hidden quads around the level, ft facing +X, missing sides skipped', async () => {
    const { skyCube } = await import('../src/bspcommon');
    const cube = skyCube({ min: [-10, -10, -10], max: [10, 10, 10] }, 'unit1_', (s) => (s === 'up' ? null : `env/unit1_${s}.tga`), [0.1, 0.1]);
    expect(cube.map((m) => m.name)).toEqual(['небо · unit1_ft', 'небо · unit1_rt', 'небо · unit1_bk', 'небо · unit1_lf', 'небо · unit1_dn']);
    expect(cube.every((m) => m.defaultHidden && m.uv2)).toBe(true);
    const ft = cube[0]!;
    expect(ft.pos[0]).toBeGreaterThan(20); // all corners at +X
    expect(ft.nor[0]).toBe(-1); // facing inwards
  });
});
