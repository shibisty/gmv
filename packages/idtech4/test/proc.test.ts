import { describe, expect, it } from 'vitest';
import { memFolder } from '@gmvjs/test-utils/folder';
import { makeProc, PROC_MAP } from '@gmvjs/test-utils/idtech';
import { loadProc, parseMapEntities, parseProc } from '../src/proc';
import { classifyMtr } from '../src/mtr';

describe('id Tech 4 .proc', () => {
  it('parses Doom 3 and Quake 4 (sky index, vertex colours) models', () => {
    for (const q4 of [false, true]) {
      const p = parseProc(makeProc(q4));
      expect(p.version).toBe(q4 ? 'PROC' : 'mapProcFile003');
      expect(p.models.map((m) => m.name)).toEqual(['_area0', 'func_static_1']);
      expect(Array.from(p.models[0]!.surfaces[0]!.pos.slice(3, 6))).toEqual([64, 0, 0]);
      expect(Array.from(p.models[0]!.surfaces[0]!.nor.slice(0, 3))).toEqual([0, 0, 1]);
    }
  });

  it('reads .map entity keys, skipping brushes', () => {
    const e = parseMapEntities(PROC_MAP);
    expect(e).toHaveLength(2);
    expect(e[1]!.get('model')).toBe('func_static_1');
    expect(e[0]!.get('classname')).toBe('worldspawn');
  });

  it('builds areas, hides skies, places entity models from the .map (origin + rotation rows)', async () => {
    const { ctx, file } = memFolder({ 'maps/t.proc': makeProc(), 'maps/t.map': PROC_MAP });
    const m = await loadProc(file('maps/t.proc'), ctx);
    const floor = m.meshes.find((x) => x.texture === 'textures/base/floor')!;
    expect(floor.vertexCount).toBe(4);
    expect(m.meshes.find((x) => x.texture === 'textures/skies/space')!.defaultHidden).toBe(true);
    const crate = m.meshes.find((x) => x.texture === 'textures/base/crate')!;
    // (1,0,0) with the X axis turned to +Y → (0,1,0), then +100 X
    expect(Array.from(crate.pos.slice(0, 3)).map((v) => Math.round(v))).toEqual([100, 1, 0]);
    expect(m.info.join('\n')).toContain('размещено 1');
  });

  it('classifies materials: sky and additive hidden, alpha-tested', () => {
    const c = classifyMtr(`
textures/a/sky { qer_editorimage x { blend add map textures/a/stars } sort sky }
textures/a/beam { translucent { blend add map textures/a/beam } }
textures/a/wall { diffusemap textures/a/wall bumpmap textures/a/wall_local }
textures/a/grate { { blend diffusemap map textures/a/grate alphaTest 0.5 } }
`);
    expect(c.get('textures/a/sky')!.hide).toBe(true);
    expect(c.get('textures/a/beam')!.hide).toBe(true);
    expect(c.get('textures/a/wall')).toEqual({ hide: false, alpha: false });
    expect(c.get('textures/a/grate')).toEqual({ hide: false, alpha: true });
  });

  it('drops the image extension from material names (as declManager does)', async () => {
    const { parseMtr } = await import('../src/mtr');
    const m = parseMtr('textures/a/pipe.tga { diffusemap textures/a/pipe_d.tga }');
    expect(m.get('textures/a/pipe')).toBe('textures/a/pipe_d.tga');
    expect(classifyMtr('textures/a/sky.tga { skybox }').get('textures/a/sky')!.hide).toBe(true);
  });
});
