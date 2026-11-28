import { describe, expect, it } from 'vitest';
import { memFolder } from '@gmvjs/test-utils/folder';
import { makeColormapPcx, makePalette, makeQ1Bsp, makeQ2Bsp, makeWal } from '@gmvjs/test-utils/idtech';
import { loadQ1Bsp, q1EntityModel } from '../src/q1bsp';
import { loadQ2Bsp, q2EntityModel, SURF } from '../src/q2bsp';

describe('Quake BSP', () => {
  for (const bsp2 of [false, true])
    it(`reads ${bsp2 ? 'BSP2' : 'v29'}: one face, miptex through the palette, brightness lightmap`, async () => {
      const { ctx, file } = memFolder({ 'maps/test.bsp': makeQ1Bsp({ bsp2 }), 'gfx/palette.lmp': makePalette() });
      const m = await loadQ1Bsp(file('maps/test.bsp'), ctx);
      expect(m.meshes).toHaveLength(1);
      const w = m.meshes[0]!;
      expect(w).toMatchObject({ texture: 'wall', vertexCount: 4 });
      expect(Array.from(w.indices)).toEqual([0, 2, 1, 0, 3, 2]);
      // texel 5 → palette (5, 250, 128)
      expect(Array.from(w.image!.rgba!.slice(20, 24))).toEqual([5, 250, 128, 255]);
      expect(w.uv[2]).toBe(1);
      expect(m.lightmap).toMatchObject({ rgb: true, scale: 2 });
      // the 2×2 luxels expanded to grey RGB, first luxel = 64
      const lm = m.lightmap!, u = w.uv2![0]!, v = w.uv2![1]!;
      const x = Math.floor(u * lm.width), y = Math.floor(v * lm.height);
      expect(Array.from(lm.data.slice((y * lm.width + x) * 3, (y * lm.width + x) * 3 + 3))).toEqual([64, 64, 64]);
      expect(m.info.join('\n')).toContain('Уровень: test');
    });

  it('uses the RGB .lit next to the map (offsets ×3)', async () => {
    const lit = new Uint8Array(8 + 12);
    lit.set([0x51, 0x4c, 0x49, 0x54, 1, 0, 0, 0]);
    lit.set([200, 10, 20], 8);
    const { ctx, file } = memFolder({ 'maps/test.bsp': makeQ1Bsp(), 'maps/test.lit': lit, 'gfx/palette.lmp': makePalette() });
    const m = await loadQ1Bsp(file('maps/test.bsp'), ctx);
    const lm = m.lightmap!, w = m.meshes[0]!, x = Math.floor(w.uv2![0]! * lm.width), y = Math.floor(w.uv2![1]! * lm.height);
    expect(Array.from(lm.data.slice((y * lm.width + x) * 3, (y * lm.width + x) * 3 + 3))).toEqual([200, 10, 20]);
    expect(m.info.join('\n')).toContain('цветное (.lit)');
  });

  it('maps point entities to their models', () => {
    const e = (cls: string, sf = 0) => new Map([['classname', cls], ['spawnflags', String(sf)]]);
    expect(q1EntityModel(e('monster_army'))).toBe('progs/soldier.mdl');
    expect(q1EntityModel(e('item_health', 2))).toBe('maps/b_bh100.bsp');
    expect(q1EntityModel(e('item_shells', 1))).toBe('maps/b_shell1.bsp');
    expect(q1EntityModel(e('info_null'))).toBeNull();
  });
});

describe('Quake II BSP', () => {
  it('reads IBSP 38: .wal texture with the colormap palette, RGB lightmap', async () => {
    const { ctx, file } = memFolder({ 'maps/q2.bsp': makeQ2Bsp(), 'textures/base/wall.wal': makeWal('base/wall', 9), 'pics/colormap.pcx': makeColormapPcx() });
    const m = await loadQ2Bsp(file('maps/q2.bsp'), ctx);
    expect(m.meshes).toHaveLength(1);
    const w = m.meshes[0]!;
    expect(w).toMatchObject({ texture: 'base/wall', vertexCount: 4 });
    expect(Array.from(w.image!.rgba!.slice(0, 4))).toEqual([9, 246, 128, 255]);
    const lm = m.lightmap!, x = Math.floor(w.uv2![0]! * lm.width), y = Math.floor(w.uv2![1]! * lm.height);
    expect(Array.from(lm.data.slice((y * lm.width + x) * 3, (y * lm.width + x) * 3 + 3))).toEqual([10, 20, 30]);
  });

  it('hides sky faces, skips nodraw, makes TRANS33 translucent', async () => {
    const files = { 'textures/base/wall.wal': makeWal('base/wall'), 'pics/colormap.pcx': makeColormapPcx() };
    const sky = await loadQ2Bsp(memFolder({ ...files, 'm.bsp': makeQ2Bsp({ flags: SURF.SKY }) }).file('m.bsp'), memFolder({ ...files, 'm.bsp': makeQ2Bsp({ flags: SURF.SKY }) }).ctx);
    expect(sky.meshes[0]!.defaultHidden).toBe(true);
    const f2 = memFolder({ ...files, 'm.bsp': makeQ2Bsp({ flags: SURF.NODRAW }) });
    await expect(loadQ2Bsp(f2.file('m.bsp'), f2.ctx)).rejects.toThrow(/нет видимой геометрии/);
    const f3 = memFolder({ ...files, 'm.bsp': makeQ2Bsp({ flags: SURF.TRANS33 }) });
    const tr = await loadQ2Bsp(f3.file('m.bsp'), f3.ctx);
    expect(tr.meshes[0]!.vertexAlpha![0]).toBeCloseTo(0.33, 5);
    expect(q2EntityModel(new Map([['classname', 'monster_soldier']]))).toBe('models/monsters/soldier/tris.md2');
  });
});
