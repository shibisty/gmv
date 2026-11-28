import { describe, expect, it } from 'vitest';
import { memFolder } from '@gmvjs/test-utils/folder';
import { makeMdc, makeQ3Bsp } from '@gmvjs/test-utils/idtech';
import { loadQ3Bsp, tessellatePatch } from '../src/q3bsp';
import { parseShaders } from '../src/shader';
import { loadMdc } from '../src/mdc';

const SHADERS = `
// comment
textures/base/wall
{
  qer_editorimage textures/base/wall_editor.tga
  {
    map $lightmap
    rgbGen identity
  }
  {
    map textures/base/wall_d.tga
    blendFunc GL_DST_COLOR GL_ZERO
  }
}
textures/base/curve
{
  surfaceparm nolightmap
  {
    map textures/sfx/glow.tga
    blendfunc add
  }
}
textures/skies/night
{
  skyparms env/night 512 -
  surfaceparm sky
}
textures/base/grate
{
  { map textures/base/grate.tga
    alphaFunc GE128 }
}
`;

describe('Quake III shaders', () => {
  it('takes the first drawn stage, flags sky / additive / alpha', () => {
    const m = parseShaders(SHADERS);
    expect(m.get('textures/base/wall')).toMatchObject({ map: 'textures/base/wall_d', lightmap: true, additive: false, sky: false });
    expect(m.get('textures/base/curve')).toMatchObject({ map: 'textures/sfx/glow', additive: true });
    expect(m.get('textures/skies/night')).toMatchObject({ sky: true });
    expect(m.get('textures/base/grate')).toMatchObject({ map: 'textures/base/grate', alpha: true });
  });
});

describe('id Tech 3 BSP', () => {
  it('tessellates a 3×3 patch into a 9×9 grid', () => {
    const ctrl = Array.from({ length: 9 }, (_, k) => ({ p: [k % 3, Math.floor(k / 3), k === 4 ? 1 : 0], st: [0, 0], lm: [0, 0], n: [0, 0, 1] }));
    const t = tessellatePatch(ctrl, 3, 3);
    expect(t.verts).toHaveLength(81);
    expect(t.idx).toHaveLength(8 * 8 * 6);
    // the centre of a quadratic patch with a raised middle control point is lifted by a quarter
    expect(t.verts[40]!.p[2]).toBeCloseTo(0.25, 5);
  });

  for (const version of [46, 47])
    it(`loads IBSP ${version}: planar faces + patches, shader textures, lightmap atlas, hidden additive shader`, async () => {
      const { ctx, file } = memFolder({ 'maps/t.bsp': makeQ3Bsp({ version }), 'scripts/base.shader': SHADERS });
      const m = await loadQ3Bsp(file('maps/t.bsp'), ctx);
      const wall = m.meshes.find((x) => x.material === 'textures/base/wall')!;
      expect(wall).toMatchObject({ texture: 'textures/base/wall_d', vertexCount: 4 });
      const curve = m.meshes.find((x) => x.material === 'textures/base/curve')!;
      expect(curve.vertexCount).toBe(81);
      expect(curve.defaultHidden).toBe(true);
      // lightmap value 100 shifted by one overbright bit
      const lm = m.lightmap!;
      expect(lm.data[0]).toBe(200);
      expect(m.info[0]).toContain(`BSP ${version}`);
    });

  it('reads ET external lightmaps maps/<name>/lm_NNNN.tga when the BSP has none', async () => {
    const bsp = makeQ3Bsp({ version: 47 });
    // cut the internal lightmap lump: zero its length in the directory
    new DataView(bsp.buffer).setInt32(8 + 14 * 8 + 4, 0, true);
    const tga = new Uint8Array(18 + 4 * 4 * 3);
    tga.set([0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 4, 0, 24, 0x20]);
    tga.fill(60, 18);
    const { ctx, file } = memFolder({ 'maps/t.bsp': bsp, 'maps/t/lm_0000.tga': tga, 'scripts/base.shader': SHADERS });
    const m = await loadQ3Bsp(file('maps/t.bsp'), ctx);
    expect(m.info.join('\n')).toContain('1 карт 4×4 (внешние lm_*.tga)');
    expect(m.lightmap!.data[0]).toBe(120);
  });
});

describe('MDC', () => {
  it('adds the compressed offset to the base frame', () => {
    const m = loadMdc(makeMdc().slice().buffer);
    const s = m.meshes[0] as unknown as { frames: { pos: Float32Array[] } };
    expect(Array.from(s.frames.pos[0]!.slice(0, 3))).toEqual([0, 0, 0]);
    expect(s.frames.pos[1]![0]).toBeCloseTo(1, 5);
    expect(s.frames.pos[1]![3]).toBeCloseTo(65, 5);
    expect(m.meshes[0]!.texture).toBe('models/test/skin');
  });
});
