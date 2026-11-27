import { describe, expect, it } from 'vitest';
import { makeCha, makeCmf, makeCsf, type AfGeo } from '@gmvjs/test-utils/atmosfear';
import { parseModels, parseShaders } from '../src/cfg';
import { loadCmf, loadCsf } from '../src/model';
import type { Archive, ArchiveEntry } from '@gmvjs/core/types';
import type { LoadContext } from '@gmvjs/core/plugin';

const SHADERS = `shader Wall
{
   effect "specular.fx"
   texture_diffusemap levels\\materials\\wall_d.tga
   if (actor_snowy = 1)
       texture_diffusemap levels\\materials\\wall_snow_d.tga
   texture_normalmap levels\\materials\\wall_n.tga
}

shader Hidden
{
   effect "color.fx"
}
`;
const ENTITIES = `entity crate01
{
 model entities\\boxes\\crate01.cmf
}
`;
const CHARACTERS = `res.setupcharacter
{
  name   Captain
  model  actors\\captain\\captain.cmf
}
`;
const enc = (s: string) => new TextEncoder().encode(s);
// a unit quad and a triangle (d == c)
const geo = (z: number, shaders = ['Wall', 'Hidden']): AfGeo => ({
  verts: [[0, 0, z], [10, 0, z], [10, 10, z], [0, 10, z]],
  faces: [[0, 1, 2, 3], [0, 2, 3, 3]],
  uv: [[[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 0], [1, 1], [0, 1], [0, 1]]],
  shaders, faceMat: [0, 1],
});

function folder(files: Record<string, Uint8Array>): { ctx: LoadContext; file: (p: string) => never } {
  const entries: ArchiveEntry[] = Object.keys(files).map((path) => ({ path, size: files[path]!.length }));
  const arch = {
    name: 'game', kind: 'folder', version: 0, entries, index: new Map(), byKey: new Map(),
    lookup: (p: string) => entries.find((e) => e.path === p || e.path.endsWith('/' + p)) ?? null,
    read: async (e: ArchiveEntry) => files[e.path]!,
  } as unknown as Archive;
  const ctx: LoadContext = { files: [], archives: [arch], sibling: async () => null, readPath: async (p) => { const e = arch.lookup(p); return e ? files[e.path]! : null; } };
  const file = (p: string) => ({ name: p.split('/').pop()!, path: p, size: files[p]!.length, arrayBuffer: async () => files[p]!.slice().buffer }) as never;
  return { ctx, file };
}

describe('AtmosFear scripts', () => {
  it('reads shaders (default branch, not the `if` variants) and entity/character models', () => {
    const sh = parseShaders(SHADERS);
    expect(sh.get('wall')).toMatchObject({ diffuse: 'levels/materials/wall_d.tga', normal: 'levels/materials/wall_n.tga', effect: 'specular.fx' });
    const m = parseModels(ENTITIES + CHARACTERS);
    expect(m.get('crate01')).toBe('entities/boxes/crate01.cmf');
    expect(m.get('captain')).toBe('characters/actors/captain/captain.cmf');
  });
});

describe('AtmosFear models and levels', () => {
  const base = {
    'data/scripts/description/materials/default/walls.cfg': enc(SHADERS),
    'data/scripts/description/entities.cfg': enc(ENTITIES),
    'data/scripts/description/characters.cfg': enc(CHARACTERS),
  };

  it('loads a CMF: quads split into triangles, per-face UVs, materials from the shaders, hidden helpers', async () => {
    const { ctx, file } = folder({ ...base, 'data/models/entities/boxes/crate01.cmf': makeCmf(geo(0)) });
    const m = await loadCmf(file('data/models/entities/boxes/crate01.cmf'), ctx);
    expect(m.meshes).toHaveLength(2);
    const [wall, hidden] = m.meshes;
    expect(wall!.texture).toBe('levels/materials/wall_d.tga');
    expect(wall!.normalMap).toBe('levels/materials/wall_n.tga');
    expect(wall!.indices.length).toBe(6);
    expect(wall!.vertexCount).toBe(4);
    expect(hidden!.indices.length).toBe(3);
    expect(hidden!.defaultHidden).toBe(true);
    expect(m.skeleton).toBeNull();
  });

  it('skins a character to two bones and turns a CHA (model-space poses) into parent-relative channels', async () => {
    const g: AfGeo = { ...geo(0, ['Wall']), faceMat: [0, 0], skin: [[0, 0, 1, 0], [0, 1, 0.5, 0.5], [1, 0, 1, 0], [1, 0, 1, 0]] };
    const bones = [{ name: 'root', parent: -1, pos: [0, 0, 0] as [number, number, number] }, { name: 'arm', parent: 0, pos: [10, 0, 0] as [number, number, number] }];
    const s = Math.SQRT1_2;
    const cha = makeCha(['root', 'arm'], 2, 0.04, [[[0, 0, 0], [0, 0, 5]], [[10, 0, 0], [0, 10, 5]]], [[[0, 0, 0, 1], [0, 0, s, s]], [[0, 0, 0, 1], [0, 0, s, s]]]);
    const { ctx, file } = folder({ ...base, 'data/models/characters/actors/captain/captain.cmf': makeCmf(g, bones), 'data/tracks/characters/actors/captain/wave.cha': cha });
    const m = await loadCmf(file('data/models/characters/actors/captain/captain.cmf'), ctx);
    expect(m.skeleton!.n).toBe(2);
    const w = m.meshes[0]!;
    expect(w.skinned).toBe(true);
    const v1 = Array.from(w.pos).findIndex((_, i) => i % 3 === 0 && w.pos[i] === 10 && w.pos[i + 1] === 0) / 3;
    expect(Array.from(w.weight.slice(v1 * 4, v1 * 4 + 2))).toEqual([0.5, 0.5]);
    expect(m.motions.map((x) => x.name)).toEqual(['wave']);
    const mo = await m.motions[0]!.load!();
    if (mo.kind !== 'node') throw new Error('kind');
    expect(mo.duration).toBeCloseTo(0.04, 5);
    // frame 1: root turned 90° about Z and lifted; the arm (world (0,10,5), same turn) sits at +10 X in the root's frame
    const arm = mo.chan.get(1)!;
    expect(arm.pos![1]![1].map((x) => Math.round(x * 1000) / 1000)).toEqual([10, 0, 0]);
    expect(arm.rot![1]![1][0]).toBeCloseTo(1, 5);
    m.skeleton!.pose(mo, 1, false);
    expect(m.skeleton!.worldV[1]![12]).toBeCloseTo(0, 4);
    expect(m.skeleton!.worldV[1]![13]).toBeCloseTo(10, 4);
  });

  it('loads a level: every CSF of the Sectors folder, merged by material, entities placed from entities.cfg', async () => {
    const files = {
      ...base,
      'data/models/entities/boxes/crate01.cmf': makeCmf(geo(0, ['Wall'])),
      'data/areas/bios1/sectors/level.csf': makeCsf([
        { name: 'hall', geo: geo(0), entities: [{ type: 'crate01', pos: [100, 0, 0], rot: [0, 1, 0, -1, 0, 0, 0, 0, 1] }, { type: 'player', pos: [0, 0, 0] }, { type: 'ghost', pos: [0, 0, 0] }] },
        { name: 'deck', geo: geo(50) },
      ]),
      'data/areas/bios1/sectors/outside.csf': makeCsf([{ name: 'ice', geo: geo(-50) }]),
    };
    const { ctx, file } = folder(files);
    const m = await loadCsf(file('data/areas/bios1/sectors/level.csf'), ctx);
    expect(m.info.join(' ')).toContain('файлов секторов: 2');
    expect(m.info.join(' ')).toContain('без модели: 1 (ghost)');
    const wall = m.meshes.filter((x) => x.material === 'Wall');
    // sectors merged into one mesh (3 quads); the entity (a quad and, by material fallback, its triangle) is an instance
    expect(wall.map((x) => x.indices.length / 3).sort()).toEqual([3, 6]);
    expect(m.instances!.placements).toHaveLength(1);
    const ent = wall.find((x) => x.indices.length === 9)!;
    // the crate turned 90°: its (10, 0) corner goes to (0, 10), then +100 X
    const xs = Array.from(ent.pos).filter((_, i) => i % 3 === 0), ys = Array.from(ent.pos).filter((_, i) => i % 3 === 1);
    expect(Math.max(...xs)).toBeCloseTo(100, 4);
    expect(Math.min(...xs)).toBeCloseTo(90, 4);
    expect(Math.max(...ys)).toBeCloseTo(10, 4);
  });
});
