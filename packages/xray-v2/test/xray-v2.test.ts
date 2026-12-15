import { describe, expect, it } from 'vitest';
import { createRegistry, ViewerSession } from '@gmvjs/core';
import type { NodeSkeleton } from '@gmvjs/core/skeleton';
import { file } from '@gmvjs/test-utils/bin';
import { makeTga } from '@gmvjs/test-utils/fixtures';
import { xrayV2Engine } from '../src/index';
import { parseLuaConfig, vec } from '../src/config';
import { frameMatrix, parseSkeleton } from '../src/model';
import { parseVfs } from '../src/vfs';
import { deflateSync } from 'node:zlib';
import { makeBindPose, makeIndices, makeTerrainCell, makeVertices, makeXr2Vfs } from './fixtures';
import { parseTerrainCell, terrainMeshes } from '../src/level';

const quad = () => ({
  vertices: makeVertices([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]),
  indices: makeIndices([0, 1, 2, 0, 2, 3]),
});
const props = (tex: string, type = 0) => `bounding_box = {\r\n\tmax = float3( 1, 1, 0 ),\r\n} -- bounding_box\r\n\r\nsource = {\r\n\ttexture_name = "${tex}",\r\n} -- source\r\n\r\ntype = ${type}\r\nversion = 0\r\n`;

describe('X-Ray 2.0 (S.T.A.L.K.E.R. 2, 2011)', () => {
  it('vfs-снимок: папки, файлы, жёсткие ссылки', () => {
    const u = makeXr2Vfs({ collision: { indices: 'abc' }, hq_collision: { link: 'collision' }, render: { x: { vertices: '12345', idx: { link: 'render/x/vertices' } } } });
    const f = parseVfs(u);
    expect([...f.keys()]).toEqual(['collision/indices', 'render/x/vertices', 'render/x/idx']);
    expect(new TextDecoder().decode(u.subarray(f.get('render/x/idx')!.off, f.get('render/x/idx')!.off + 5))).toBe('12345');
  });

  it('Lua-конфиги движка: таблицы, строки, float3, вызовы, комментарии', () => {
    const c = parseLuaConfig('material = create_property_table ( {\n\t__super_tables = {\n\t\t"modules[\'materials/metal.material\'].material",\n\t}, -- x\n\ta = float3( 1, -2.5, 3e2 ),\n\tb = true,\n}, this )\nskeleton = "resources/animations/skeletons/neutral_01"\r\n');
    expect(c.skeleton).toBe('resources/animations/skeletons/neutral_01');
    const t = (c.material as { args: Array<Record<string, unknown>> }).args[0]!;
    expect(vec(t.a as never)).toEqual([1, -2.5, 300]);
    expect(t.b).toBe(true);
    expect(t.__super_tables).toEqual({ 1: "modules['materials/metal.material'].material" });
    expect(parseSkeleton('object_movement = {\r\n\tRoot = {\r\n\t\tHips = {\r\n\t\t}, -- Hips\r\n\t}, -- Root\r\n} -- object_movement\r\n'))
      .toEqual([{ name: 'object_movement', parent: -1 }, { name: 'Root', parent: 0 }, { name: 'Hips', parent: 1 }]);
  });

  it('матрица кадра: поворот по create_rotation, перенос в последней строке', () => {
    const m = frameMatrix([1, 2, 3], [0, 0, Math.PI / 2]);
    expect(Array.from(m).map((x) => Math.round(x * 1e6) / 1e6 + 0)).toEqual([0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1]);
  });

  it('сессия: папка resources — модель, материал из исходников с наследованием, текстура .tga', async () => {
    const q = quad();
    const model = makeXr2Vfs({
      collision: { indices: makeIndices([0, 1, 2]), vertices: q.vertices },
      render: { export_properties: props(''), barrel_s: { indices: q.indices, vertices: q.vertices, export_properties: props('props/barrel/old') }, other_s: { indices: q.indices, vertices: q.vertices, export_properties: props('work\\dry leafes\\leaves') } },
    });
    const settings = 'lod_hierrarchy = {\r\n\tLOD0 = {\r\n\t\tsurfaces = {\r\n\t\t\tbarrel_s = "",\r\n\t\t\tother_s = "",\r\n\t\t}, -- surfaces\r\n\t}, -- LOD0\r\n} -- lod_hierrarchy\r\n\r\nmaterial_settings = {\r\n\tbarrel_s = {\r\n\t\tmaterial_name = "props/barrel/barrel_1_rad",\r\n\t}, -- barrel_s\r\n} -- material_settings\r\n';
    const inst = 'material = create_property_table ( {\r\n\t__super_tables = {\r\n\t\t"modules[\'materials/metal.material\'].material",\r\n\t},\r\n\tg_stage = create_property_table ( {\r\n\t\t__super_tables = {\r\n\t\t\t"modules[\'materials/metal.material\'].material.g_stage",\r\n\t\t},\r\n\t\teffect = create_property_table ( {\r\n\t\t\t__super_tables = {\r\n\t\t\t\t"modules[\'materials/metal.material\'].material.g_stage.effect",\r\n\t\t\t},\r\n\t\t\ttexture_diffuse = create_property_table ( {\r\n\t\t\t\tvalue = "props/barrel/barrel_1",\r\n\t\t\t}, this ),\r\n\t\t\ttexture_normal = create_reference( "modules[\'materials/metal.material\'].material.g_stage.effect.texture_normal", this ),\r\n\t\t}, this ),\r\n\t}, this ),\r\n}, this )\r\n';
    const base = 'material = {\r\n\tg_stage = {\r\n\t\teffect = {\r\n\t\t\ttexture_normal = {\r\n\t\t\t\tvalue = "common/flat_nmap",\r\n\t\t\t},\r\n\t\t\tuse_alpha_test = {\r\n\t\t\t\tvalue = true,\r\n\t\t\t},\r\n\t\t},\r\n\t},\r\n}\r\n';
    const R = 'xr2-dsgn/resources/';
    const s = new ViewerSession(createRegistry([xrayV2Engine]), 'stalker2-2011');
    await s.addFolderAsync([
      file(model, 'barrel_metal01.model', R + 'exported/models/props/barrel/barrel_metal01.model'),
      file(settings, 'settings', R + 'sources/models/props/barrel/barrel_metal01.model/settings'),
      file(inst, 'barrel_1_rad.material', R + 'sources/material_instances/props/barrel/barrel_1_rad.material'),
      file(base, 'metal.material', R + 'sources/materials/metal.material'),
      file(makeTga(false), 'barrel_1.tga', R + 'sources/textures/props/barrel/barrel_1.tga'),
    ]);
    const a = s.archives[0]!;
    const m = (await s.loadModel([a.fileOf(a.lookup(R + 'exported/models/props/barrel/barrel_metal01.model')!)]))!;
    expect(m.meshes.map((x) => [x.name, x.texture, x.normalMap ?? '', !!x.alphaTest])).toEqual([
      ['barrel_s', 'textures/props/barrel/barrel_1', 'textures/common/flat_nmap', true],
      ['other_s', 'textures/work/dry leafes/leaves', '', false],
    ]);
    expect(Array.from(m.meshes[0]!.indices)).toEqual([0, 1, 2, 0, 2, 3]);
    expect((await s.resolveTexture(0)).image?.width).toBeGreaterThan(0);
  });

  it('персонаж: skinned_model, скелет и bind_pose, веса костей', async () => {
    const pos = [[0, 0, 0], [1, 0, 0], [1, 1, 0]];
    const skel = makeXr2Vfs({
      skeleton: 'skeleton = "resources/animations/skeletons/test"\r\n',
      render: {
        bind_pose: makeBindPose([{ name: 'Hips', pos: [0, 1, 0] }, { name: 'Spine', pos: [0, 1.5, 0] }]),
        body_sg: { indices: makeIndices([0, 1, 2]), vertices: makeVertices(pos, [[0, 0], [1, 0], [1, 1]], pos.map(() => ({ m: [1, 0, 0, 0], w: [0.75, 0.25, 0] }))), export_properties: props('character/x', 47) },
      },
    });
    const R = 'resources/';
    const s = new ViewerSession(createRegistry([xrayV2Engine]), 'stalker2-2011');
    await s.addFolderAsync([
      file(skel, 'x.skinned_model', R + 'exported/models/character/x.skinned_model'),
      file('object_movement = {\r\n\tHips = {\r\n\t\tSpine = {\r\n\t\t}, -- Spine\r\n\t}, -- Hips\r\n} -- object_movement\r\n', 'test.skeleton', R + 'exported/animations/skeletons/test.skeleton'),
    ]);
    const a = s.archives[0]!;
    const m = (await s.loadModel([a.fileOf(a.lookup(R + 'exported/models/character/x.skinned_model')!)]))!;
    const sk = m.skeleton as NodeSkeleton;
    expect(sk.nodes.map((n) => n.name)).toEqual(['object_movement', 'Hips', 'Spine']);
    expect(Array.from(sk.nodes[2]!.local).slice(12, 15)).toEqual([0, 0.5, 0]);
    const me = m.meshes[0]!;
    expect([me.skinned, me.texture, Array.from(me.bone.slice(0, 2)), Array.from(me.weight.slice(0, 2))]).toEqual([true, 'textures/character/x', [2, 1], [0.75, 0.25]]);
  });

  it('террейн: ячейки по ключам, стыки, текстура треугольника по весам', async () => {
    const cell = await parseTerrainCell(makeTerrainCell(deflateSync, 3, ['terrain/grass', 'terrain/mud'], (c, r) => c + r, (c) => (c === 2 ? 1 : 0)));
    expect([cell.side, cell.size, cell.textures]).toEqual([3, 2, ['terrain/grass', 'terrain/mud']]);
    const ms = terrainMeshes([{ x: 1, z: -1, cell }]);
    expect(ms.map((m) => [m.name, m.texture])).toEqual([['Террейн · grass', 'textures/terrain/grass'], ['Террейн · mud', 'textures/terrain/mud']]);
    const xs = ms.flatMap((m) => Array.from(m.pos).filter((_, i) => i % 3 === 0)), zs = ms.flatMap((m) => Array.from(m.pos).filter((_, i) => i % 3 === 2));
    expect([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]).toEqual([2, 4, -4, -2]);
    expect(ms.reduce((n, m) => n + m.indices.length / 3, 0)).toBe(8);
  });

  it('уровень: проект .xprj — модель, композит из библиотеки, террейн', async () => {
    const q = quad();
    const model = makeXr2Vfs({ render: { box_s: { indices: q.indices, vertices: q.vertices, export_properties: props('props/box') } } });
    const xprj = `camera = {\r\n} -- camera\r\n\r\nobjects = {
	["a"] = {
		lib_name = "props/box",
		name = "box(1)",
		position = float3( 10, 0, 0 ),
		rotation = float3( 0, 0, 0 ),
		scale = float3( 1, 1, 1 ),
		tool_name = "solid_visual",
	},
	["b"] = {
		lib_name = "ground/wall",
		objects = {
			["box(2)"] = create_property_table ( {
				__super_tables = {
					"modules['library/composite/composite.library'].library[\\"g1\\"].objects[\\"box(2)\\"]",
				},
				position = float3( 20, 0, 0 ),
				rotation = float3( 0, 1.5707963, 0 ),
			}, this ),
		},
		tool_name = "composite",
	},
	["c"] = {
		nodes = {
			{
				key = int2( 0, 0 ),
			},
		},
		tool_name = "terrain",
	},
	["d"] = { name = "pine", position = float3( 1, 2, 3 ), tool_name = "speedtree", },
}
`;
    const lib = 'library = {\r\n\t["g1"] = {\r\n\t\tobjects = {\r\n\t\t\t["box(2)"] = {\r\n\t\t\t\tlib_name = "props/box",\r\n\t\t\t\tscale = float3( 2, 2, 2 ),\r\n\t\t\t\ttool_name = "solid_visual",\r\n\t\t\t},\r\n\t\t},\r\n\t},\r\n}\r\n';
    const R = 'resources/';
    const s = new ViewerSession(createRegistry([xrayV2Engine]), 'stalker2-2011');
    await s.addFolderAsync([
      file(model, 'box.model', R + 'exported/models/props/box.model'),
      file(xprj, 'project.xprj', R + 'sources/projects/lvl/project.xprj'),
      file(lib, 'composite.library', R + 'sources/library/composite/composite.library'),
      file(makeTerrainCell(deflateSync, 3, ['terrain/grass'], () => 0), '0_0.terr', R + 'sources/projects/lvl/terrain/0_0.terr'),
    ]);
    expect(s.archiveModels().items.map((i) => i.entry.path)).toContain(R + 'sources/projects/lvl/project.xprj');
    const a = s.archives[0]!;
    const m = (await s.loadModel([a.fileOf(a.lookup(R + 'sources/projects/lvl/project.xprj')!)]))!;
    expect(m.instances!.placements.map((p) => [p.name, p.pose[12], Math.round(p.pose[0]! * 1000) / 1000 + 0])).toEqual([['box(1)', 10, 1], ['box(2)', 20, 0], ['terrain', 0, 1], ['pine', 1, 1]]);
    expect(m.meshes.map((x) => x.name)).toEqual(['box', 'Террейн · grass', 'Метки · деревья SpeedTree']);
    expect(m.info.join('\n')).toMatch(/Террейн: 1 ячеек/);
  });
});
