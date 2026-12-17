import { describe, expect, it } from 'vitest';
import { quicklzDecompress } from '../../4a/src/quicklz';
import { openVfi, parseVfi } from '../../4a/src/vfs';
import { metroLevelModel } from '../../4a/src/level';
import { ddsFromPieces, pieceFormat } from '../../4a/src/texture';
import { decodeDDS } from '@gmvjs/core/images/dds';
import { createRegistry } from '@gmvjs/core';
import { allEngines } from '../src/index';
import { file } from '@gmvjs/test-utils/bin';
import { makeMotion, makeMetroConfig, makeMetroLevel, makeSkinnedModel, makeStaticModel, makeVfi, metroEntity, packLevelBin, quicklzCompress, IDENT } from '@gmvjs/test-utils/metro';
import { metroEntities, parseMetroConfig, cfgGet } from '../../4a/src/config';
import { listMetroMotions, metroModelFromData, parseMetroSkeletonBin, readMetroModel } from '../../4a/src/model';
import { placeLevelObjects } from '../../4a/src/objects';
import { ViewerSession } from '@gmvjs/core';
import { exportXraySdk } from '../../xray-v1/src/export';
import { applyPlacement } from '@gmvjs/core/scene';
import { objectMeshes, parseObject } from '../../xray-v1/src/object';
import { parseIni, placeMesh, sceneObjects } from '../../xray-v1/src/scene';

const enc = (s: string) => new TextEncoder().encode(s);

describe('4A Engine (Metro 2033)', () => {
  it('QuickLZ уровня 3: литералы, совпадения, хвост; несколько слов управления', () => {
    for (const s of ['abcabcabcabcabcabc-the-end-0123456789', 'x'.repeat(200) + 'tail-0123456789', 'короткий текст без повторов ' + '0123456789'.repeat(5)]) {
      const u = enc(s);
      expect(quicklzDecompress(quicklzCompress(u), u.length)).toEqual(u);
    }
  });

  it('.vfi + .vfs: имена с XOR, сжатые и несжатые файлы, «content\\\\» убирается из пути', async () => {
    const lvl = enc('level data '.repeat(20)), tex = new Uint8Array(64).fill(7);
    const { vfi, vfs } = makeVfi([{ path: 'content\\maps\\test\\level', data: lvl, compress: true }, { path: 'content\\textures\\floor\\floor_01.512', data: tex }]);
    expect(parseVfi(vfi)[0]!.files.map((f) => f.path)).toEqual(['content\\maps\\test\\level', 'content\\textures\\floor\\floor_01.512']);
    const reg = createRegistry(allEngines);
    expect((await reg.archiveFor(file(vfi, 'content.vfi')))?.id).toBe('4a-vfi');
    const a = await openVfi(file(vfi, 'content.vfi'), [file(vfs, 'data.vfs0')]);
    expect(a.entries.map((e) => e.path)).toEqual(['maps/test/level', 'textures/floor/floor_01.512']);
    expect(await a.read(a.lookup('maps/test/level')!)).toEqual(lvl);
    expect(await a.read(a.lookup('textures/floor/floor_01.512')!)).toEqual(tex);
    await expect(openVfi(file(vfi, 'content.vfi'), [])).rejects.toThrow(/data\.vfs0/);
  });

  it('патчи Steam content.upk*: файлы поверх .vfi (по порядку номеров), новые файлы добавляются; level.bin патча без имён полей', async () => {
    const { makeUpk, makeLevelBin2033Patch } = await import('@gmvjs/test-utils/metro');
    const { crc32str, metroEntitiesNoDebug } = await import('../../4a/src/levelbin-ll');
    const old = enc('old scripts'), v1 = enc('patch one '.repeat(10)), v2 = enc('patch two');
    const { vfi, vfs } = makeVfi([{ path: 'content\\scripts.bin', data: old }, { path: 'content\\a.txt', data: enc('a') }]);
    const upk0 = makeUpk([{ path: 'content\\scripts.bin', data: v1, compress: true }, { path: 'content\\maps\\new\\level.bin', data: enc('n') }]);
    const upk1 = makeUpk([{ path: 'content\\scripts.bin', data: v2 }]);
    const reg = createRegistry(allEngines);
    expect(reg.archiveExtensions()).toContain('upk1');
    const a = await openVfi(file(vfi, 'content.vfi'), [file(vfs, 'data.vfs0'), file(upk1, 'content.upk1'), file(upk0, 'content.upk0')]);
    expect(a.entries.map((e) => e.path).sort()).toEqual(['a.txt', 'maps/new/level.bin', 'scripts.bin']);
    expect(await a.read(a.lookup('scripts.bin')!)).toEqual(v2);
    expect(await a.read(a.lookup('maps/new/level.bin')!)).toEqual(enc('n'));
    // the patched level.bin: objects with the 2033 layout; a class with own fields before the uobject part
    const pose = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 4, 5, 6, 1];
    const bin = makeLevelBin2033Patch([
      { cls: 'STATICPROP', name: 's', visual: 'static\\box', pose, id: 1 },
      { cls: 'o_hlamp', name: 'l', visual: 'static\\lamp', pose: IDENT, id: 2, pre: 9 },
      { cls: 'o_hlamp', name: 'l2', visual: '', pose: IDENT, id: 3, pre: 9 },
    ], crc32str);
    const r = metroEntitiesNoDebug(bin.subarray(8))!;
    expect(r.version).toBe(0);
    expect(r.entities.map((e) => [e.cls, e.name, e.visual, e.id])).toEqual([['STATICPROP', 's', 'static\\box', 1], ['o_hlamp', 'l', 'static\\lamp', 2], ['o_hlamp', 'l2', '', 3]]);
    expect(r.entities[0]!.pose).toEqual(pose);
  });

  it('ткань softbodies: .model с одним заголовком, форма из .sftmdl_pc рядом', async () => {
    const { makeSoftbody } = await import('@gmvjs/test-utils/metro');
    const { model, sftmdl } = makeSoftbody();
    const d = await readMetroModel(model, async (rel) => (rel === 'softbodies/curtain.sftmdl_pc' ? sftmdl : null), 'softbodies/curtain');
    expect(d.missing).toEqual([]);
    const p = d.parts[0]!;
    expect([p.texture, p.pos, p.idx, p.uv]).toEqual(['wm\\wm_story', [0, 0, 0, 1, 0, 0, 0, -1, 0], [0, 1, 2], [0, 0.25, 0.5, 0.25, 1, 0.25]]);
    expect((await readMetroModel(model, async () => null, 'softbodies/curtain')).missing).toEqual(['softbodies/curtain.sftmdl_pc']);
  });

  it('уровень: визуал -> меш с текстурой шейдера, UV × 1024, нормаль из D3DCOLOR, левая система', () => {
    const { level, geom } = makeMetroLevel();
    const m = metroLevelModel(level, geom, 'test');
    expect(m.flipZ).toBe(true);
    expect(m.meshes).toHaveLength(1);
    const x = m.meshes[0]!;
    expect([x.texture, x.material]).toEqual(['concrete\\floor_01', 'materials\\concrete']);
    expect(Array.from(x.uv)).toEqual([0, 0, 2, 0, 2, 2, 0, 2]);
    expect(x.nor[1]).toBeCloseTo(1, 1);
    expect(Array.from(x.indices)).toEqual([0, 2, 1, 0, 3, 2]);
  });

  it('текстуры: формат по размеру куска, DDS из кусков 1024 + 512 (с mip-уровнями)', () => {
    const chain512 = (bpb: number) => { let t = 0; for (let w = 512; w >= 1; w >>= 1) t += Math.max(1, w / 4) ** 2 * bpb; return t; };
    expect(pieceFormat(512, chain512(8))).toEqual({ fourcc: 'DXT1', mips: 10 });
    expect(pieceFormat(512, chain512(16))).toEqual({ fourcc: 'DXT5', mips: 10 });
    expect(pieceFormat(1024, 256 * 256 * 8)).toEqual({ fourcc: 'DXT1', mips: 1 });
    const dds = ddsFromPieces([{ side: 512, data: new Uint8Array(chain512(8)) }, { side: 1024, data: new Uint8Array(256 * 256 * 8) }]);
    const dv = new DataView(dds.buffer);
    expect([dv.getUint32(12, true), dv.getUint32(28, true), String.fromCharCode(...dds.subarray(84, 88))]).toEqual([1024, 11, 'DXT1']);
    expect(decodeDDS(dds.buffer.slice(0) as ArrayBuffer).width).toBe(1024);
  });

  it('бинарный конфиг: поля по таблице строк, подсказки, тип-подсказка со значением, массив и секции', () => {
    const cfg = parseMetroConfig(makeMetroConfig([
      ['count_a', 'u32', 7],
      ['startup', 'section', [['envmap', 'texture, str_shared', null], ['envmap', 'stringz', 'env\\menu'], ['view_distance', 'fp32', 250]]],
      ['entities', 'array', [['count', 'u32', 2], metroEntity('box_0001', 'STATICPROP', 'static\\props\\box', IDENT), metroEntity('gun', 'WEAPON_AK_74', 'dynamic\\wpn\\ak', IDENT, 5)]],
    ]));
    expect(cfgGet(cfg.root, 'count_a')?.value).toBe(7);
    const st = cfgGet(cfg.root, 'startup')!.value as never[];
    expect(cfgGet(st, 'envmap')?.value).toBe('env\\menu');
    expect(cfgGet(st, 'view_distance')?.value).toBe(250);
    const es = metroEntities(cfg);
    expect(es.map((e) => [e.name, e.cls, e.visual, e.parent])).toEqual([['box_0001', 'STATICPROP', 'static\\props\\box', 0xffff], ['gun', 'WEAPON_AK_74', 'dynamic\\wpn\\ak', 5]]);
    expect(cfgGet(es[0]!.fields, 'backlight_ref')?.value).toBe(0xffff);
    expect(cfgGet(es[0]!.fields, 'dao_val')?.value).toBe(1);
  });

  it('модель: статика (позиция f32, UV f32) и скин (.mesh + .skeleton, кости по родителям, таблица костей меша)', async () => {
    const st = await readMetroModel(makeStaticModel(), async () => null);
    const sm = metroModelFromData(st, 'box');
    expect(sm.meshes[0]!.texture).toBe('props\\box');
    expect(Array.from(sm.meshes[0]!.pos)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(Array.from(sm.meshes[0]!.uv)).toEqual([0, 0, 1, 0, 0, 1]);
    const { model, mesh, skeleton } = makeSkinnedModel(), files: Record<string, Uint8Array> = { 'dynamic/test/body.mesh': mesh, 'dynamic/test/rig.skeleton': skeleton };
    const d = await readMetroModel(model, async (rel) => files[rel] ?? null);
    expect(d.missing).toEqual([]);
    const m = metroModelFromData(d, 'rig'), x = m.meshes[0]!, sk = m.skeleton!;
    expect(x.skinned).toBe(true);
    expect(Array.from(x.pos)).toEqual([0, 1, 0, 1, 1, 0, 0, 2, 0]);
    expect(Array.from(x.uv)).toEqual([0.5, 1, 0.5, 1, 0.5, 1]);
    // skeleton reordered: root (0) before a_child (1); vertex 1 is bound to a_child
    expect(sk.parent).toEqual([-1, 0]);
    expect([x.bone[0], x.bone[4], x.bone[8]]).toEqual([0, 1, 0]);
    sk.pose(null, 0, false);
    expect(Array.from(sk.worldV[1]!.subarray(12, 15))).toEqual([1, 1, 0]);
    for (const s of sk.skinV) s.forEach((v, k) => expect(v).toBeCloseTo(k % 5 === 0 ? 1 : 0, 9));
  });

  it('объекты level.bin: модели по позам, прикреплённые пропускаются, зеркальная поза меняет обход', async () => {
    const shift = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 5, 1], mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const bin = packLevelBin(makeMetroConfig([['entities', 'array', [['count', 'u32', 3],
      metroEntity('a', 'STATICPROP', 'static\\props\\box', shift), metroEntity('b', 'STATICPROP', 'static\\props\\box', mirror),
      metroEntity('c', 'WEAPON_AK_74', 'static\\props\\box', IDENT, 1), metroEntity('d', 'STATICPROP', 'static\\props\\none', IDENT)]]]));
    const box = makeStaticModel();
    const r = await placeLevelObjects(bin, async (rel) => (rel === 'static/props/box.model' ? box : null));
    expect(r.meshes).toHaveLength(1);
    const m = r.meshes[0]!;
    expect(Array.from(m.pos.subarray(0, 9))).toEqual([10, 0, 5, 11, 0, 5, 10, 1, 5]);
    expect(Array.from(m.pos.subarray(9, 18)).map((v) => v + 0)).toEqual([0, 0, 0, -1, 0, 0, 0, 1, 0]);
    expect(Array.from(m.indices)).toEqual([0, 1, 2, 3, 5, 4]);
    expect(r.info.join('\n')).toMatch(/показано 2/);
    expect(r.info.join('\n')).toMatch(/не показаны: 1/);
    expect(r.info.join('\n')).toMatch(/static\/props\/none/);
  });

  it('level.bin Last Light / Redux: без имён полей, классы по crc32, место uobject по форме, прикреплённое к персонажу скрыто', async () => {
    const { makeLevelBinLL } = await import('@gmvjs/test-utils/metro');
    const { metroEntitiesNoDebug, crc32str } = await import('../../4a/src/levelbin-ll');
    const rot = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 3, 2, 1, 1];
    const ents = [
      { cls: 'STATICPROP', name: 'a', visual: 'static\\props\\box@wet', pose: rot, id: 1 },
      { cls: 'o_hlamp', name: 'lamp', visual: 'static\\props\\box', pose: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 5, 5, 1], id: 2, pre: 12 },
      { cls: 'o_hlamp', name: 'lamp2', visual: 'static\\props\\box', pose: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 6, 5, 5, 1], id: 3, pre: 12, parent: 1 },
      { cls: 'NPC_FX', name: 'npc', visual: '', pose: IDENT, id: 4 },
      { cls: 'AMMO', name: 'ammo', visual: 'static\\props\\box', pose: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 7, 0, 0, 1], id: 5, parent: 4 },
    ];
    const box = makeStaticModel();
    for (const redux of [false, true]) {
      const bin = makeLevelBinLL(ents, redux, crc32str);
      const r = metroEntitiesNoDebug(bin.subarray(8))!;
      expect(r.version).toBe(redux ? 30 : 29);
      expect(r.entities.map((e) => [e.cls, e.name, e.parent])).toEqual([['STATICPROP', 'a', 0xffff], ['o_hlamp', 'lamp', 0xffff], ['o_hlamp', 'lamp2', 1], ['NPC_FX', 'npc', 0xffff], ['AMMO', 'ammo', 4]]);
      expect(r.entities[0]!.pose).toEqual(rot);
      const placed = await placeLevelObjects(bin, async (rel) => (rel === 'static/props/box.model' ? box : null));
      expect(placed.instances.placements.map((p) => p.name)).toEqual(['a', 'lamp', 'lamp2']);
      expect(placed.info.join('\n')).toMatch(/версия (29|30).*показано 3/);
      expect(placed.info.join('\n')).toMatch(/персонажам и оружию не показаны: 1/);
      // the first vertex (0,0,0) → position; (1,0,0) → row 0 + position
      expect(Array.from(placed.meshes[0]!.pos.subarray(0, 6))).toEqual([3, 2, 1, 3, 2, 0]);
    }
  });

  it('пресеты модели (0x20): текстура и шейдер по имени поверхности; часть collision_part скрыта, в уровне не ставится; визуал «…@пресет»', async () => {
    const { makeLevelBinLL } = await import('@gmvjs/test-utils/metro');
    const { crc32str } = await import('../../4a/src/levelbin-ll');
    const box = makeStaticModel('props\\box', { surfaces: ['m_box', 'collision_part_0'], presets: [{ name: 'wet', overrides: [['m_box', 'props\\box_wet', 'geometry\\default_wet']] }] });
    const d = await readMetroModel(box, async () => null);
    expect([d.parts.map((p) => p.surface), d.presets!.map((p) => p.name)]).toEqual([['m_box', 'collision_part_0'], ['wet']]);
    const plain = metroModelFromData(d, 'box'), wet = metroModelFromData(d, 'box', 'wet');
    expect(plain.meshes.map((m) => [m.texture, !!m.defaultHidden])).toEqual([['props\\box', false], ['props\\box', true]]);
    expect(wet.meshes.map((m) => [m.texture, m.shader])).toEqual([['props\\box_wet', 'geometry\\default_wet'], ['props\\box', 'geometry\\default']]);
    expect(plain.options![0]!.values.map((v) => v.id)).toEqual(['', 'wet']);
    const bin = makeLevelBinLL([{ cls: 'STATICPROP', name: 'a', visual: 'static\\props\\box@wet', pose: IDENT, id: 1 }, { cls: 'STATICPROP', name: 'b', visual: 'static\\props\\box', pose: IDENT, id: 2 }], true, crc32str);
    const r = await placeLevelObjects(bin, async (rel) => (rel === 'static/props/box.model' ? box : null));
    expect(r.instances.protos.map((p) => [p.name, p.parts.length])).toEqual([['static/props/box@wet', 1], ['static/props/box', 1]]);
    expect(r.meshes.map((m) => m.texture).sort()).toEqual(['props\\box', 'props\\box_wet']);
  });

  it('level.bin LL/Redux: вещь на персонаже ставится по локатору его скелета в позе привязки, без кости — скрыта', async () => {
    const { makeLevelBinLL, makeSkeletonBin } = await import('@gmvjs/test-utils/metro');
    const { crc32str } = await import('../../4a/src/levelbin-ll');
    const id = [0, 0, 0, 1];
    const sb = makeSkeletonBin(0x77, 'test\\rig', [{ name: 'a_child', parent: 'root', q: id, t: [1, 0, 0] }, { name: 'root', parent: '', q: id, t: [0, 1, 0] }],
      [{ name: 'loc_hat', parent: 'root', q: id, t: [0, 2, 0] }]);
    const { model, mesh } = makeSkinnedModel(), box = makeStaticModel();
    const files: Record<string, Uint8Array> = { 'dynamic/test/body.mesh': mesh, 'dynamic/test/rig.skeleton.bin': sb, 'dynamic/test/npc.model': model, 'static/props/box.model': box };
    const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
    const bin = makeLevelBinLL([
      { cls: 'NPC_FX', name: 'npc', visual: 'dynamic\\test\\npc', pose: at(10), id: 1 },
      { cls: 'EFFECT', name: 'hat', visual: 'static\\props\\box', pose: at(99), id: 2, parent: 1, attBone: 'loc_hat' },
      { cls: 'WEAPON_AK_74', name: 'ak', visual: 'static\\props\\box', pose: at(50), id: 3, parent: 1 },
    ], false, crc32str);
    const r = await placeLevelObjects(bin, async (rel) => files[rel] ?? null);
    expect(r.instances.placements.map((p) => [p.name, p.pose.slice(12, 15)])).toEqual([['npc', [10, 0, 0]], ['hat', [10, 3, 0]]]);
    expect(r.info.join('\n')).toMatch(/по костям: 1\n.*не показаны: 1/);
  });

  it('уровень из .vfi: геометрия + объекты level.bin; .model открывается с .mesh и .skeleton из архива', async () => {
    const { level, geom } = makeMetroLevel(), sk = makeSkinnedModel();
    const bin = packLevelBin(makeMetroConfig([['entities', 'array', [['count', 'u32', 1], metroEntity('a', 'STATICPROP', 'static\\props\\box', IDENT)]]]));
    const { vfi, vfs } = makeVfi([
      { path: 'content\\maps\\test\\level', data: level }, { path: 'content\\maps\\test\\level.geom_pc', data: geom, compress: true },
      { path: 'content\\maps\\test\\level.bin', data: bin }, { path: 'content\\meshes\\static\\props\\box.model', data: makeStaticModel(), compress: true },
      { path: 'content\\meshes\\dynamic\\test\\guy.model', data: sk.model }, { path: 'content\\meshes\\dynamic\\test\\body.mesh', data: sk.mesh },
      { path: 'content\\meshes\\dynamic\\test\\rig.skeleton', data: sk.skeleton },
    ]);
    const s = new ViewerSession(createRegistry(allEngines), 'metro2033');
    await s.addArchives([file(vfi, 'content.vfi'), file(vfs, 'data.vfs0')]);
    const a = s.archives[0]!;
    const lv = await s.loadModel([a.fileOf(a.lookup('maps/test/level')!)]);
    expect(lv?.meshes.map((m) => m.texture)).toEqual(['concrete\\floor_01', 'props\\box']);
    expect(lv?.info.join('\n')).toMatch(/level\.bin: объектов 1/);
    const guy = await s.loadModel([a.fileOf(a.lookup('meshes/dynamic/test/guy.model')!)]);
    expect(guy?.skeleton?.n).toBe(2);
    expect(guy?.meshes[0]!.texture).toBe('act\\body');
  });

  it('экспорт в X-Ray SDK: объекты level.bin — по .object на модель, в сцене ссылки с поворотом, масштабом и позицией', async () => {
    const c = Math.cos(0.7), sn = Math.sin(0.7), k = 2;
    // rotation about Y with scale 2 (rows × 2), translation (3, 1, -4); the second pose is mirrored
    const pose = [k * c, 0, -k * sn, 0, 0, k, 0, 0, k * sn, 0, k * c, 0, 3, 1, -4, 1], mirror = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const bin = packLevelBin(makeMetroConfig([['entities', 'array', [['count', 'u32', 3],
      metroEntity('box_a', 'STATICPROP', 'static\\props\\box', pose), metroEntity('box_b', 'STATICPROP', 'static\\props\\box', IDENT), metroEntity('box_m', 'STATICPROP', 'static\\props\\box', mirror)]]]));
    const { level, geom } = makeMetroLevel();
    const { vfi, vfs } = makeVfi([{ path: 'content\\maps\\t\\level', data: level }, { path: 'content\\maps\\t\\level.geom_pc', data: geom }, { path: 'content\\maps\\t\\level.bin', data: bin }, { path: 'content\\meshes\\static\\props\\box.model', data: makeStaticModel() }]);
    const s = new ViewerSession(createRegistry(allEngines), 'metro2033');
    await s.addArchives([file(vfi, 'content.vfi'), file(vfs, 'data.vfs0')]);
    const a = s.archives[0]!, model = (await s.loadModel([a.fileOf(a.lookup('maps/t/level')!)]))!;
    expect(model.instances?.placements).toHaveLength(3);
    // instance ranges in the merged mesh: recomputing from the pose gives the same vertices and indices
    const om = model.meshes[model.instances!.meshes[0]!]!, pos0 = Array.from(om.pos), idx0 = Array.from(om.indices);
    for (let i = 0; i < 3; i++) applyPlacement(model, i);
    expect(Array.from(om.pos)).toEqual(pos0);
    expect(Array.from(om.indices)).toEqual(idx0);
    expect(model.instances!.placements.map((p) => p.group)).toEqual(['STATICPROP', 'STATICPROP', 'STATICPROP']);
    const { files, report } = await exportXraySdk(model, { name: 't', cell: 0 });
    const keys = [...files.keys()].filter((x) => x.endsWith('.object')).sort();
    expect(keys).toEqual(['rawdata/objects/gmv/t/props/box.object', 'rawdata/objects/gmv/t/t.object', 'rawdata/objects/gmv/t/t_mirrored.object']);
    const part = parseIni(new TextDecoder('windows-1251').decode(files.get('rawdata/levels/t/scene_object.part')));
    const refs = sceneObjects(part), ra = refs.find((r) => r.name === 'box_a')!;
    expect(refs.map((r) => r.reference).sort()).toEqual(['gmv\\t\\props\\box', 'gmv\\t\\props\\box', 'gmv\\t\\t', 'gmv\\t\\t_mirrored']);
    const proto = objectMeshes(parseObject(new Uint8Array(files.get('rawdata/objects/gmv/t/props/box.object')!).buffer as ArrayBuffer))[0]!;
    const placed = placeMesh(proto, ra);
    // model vertex (1, 0, 0) -> (1, 0, 0)·M
    const v = [...Array(proto.pos.length / 3).keys()].find((i) => Math.abs(proto.pos[i * 3]! - 1) < 1e-6)!;
    expect(placed.pos[v * 3]).toBeCloseTo(3 + k * c, 4);
    expect(placed.pos[v * 3 + 1]).toBeCloseTo(1, 4);
    expect(placed.pos[v * 3 + 2]).toBeCloseTo(-4 - k * sn, 4);
    expect(report.join('\n')).toMatch(/Объекты уровня: 3 экземпляров, 1 моделей.*зеркальных 1/);
  });

  it('анимация .motion: кости по маске скелета, сопряжённый кватернион, позиция по ключам; список из архива с ленивой загрузкой', async () => {
    const sk = makeSkinnedModel(), s45 = Math.SQRT1_2;
    // a_child (bone 0 in the file): rotation 90° (as in the skeleton) -> 180° about Y (the file quaternion is conjugated), root (1): height 1 -> 2
    const motion = makeMotion(0x1234, 2, 3, [
      { bone: 0, rot: [[0, -s45, 0, s45], [0, -Math.sin(3 * Math.PI / 8), 0, Math.cos(3 * Math.PI / 8)], [0, -1, 0, 0]], pos: [[1, 0, 0]], small3: true },
      { bone: 1, rot: [[0, 0, 0, 1]], pos: [[0, 1, 0], [0, 1.5, 0], [0, 2, 0]] },
    ]);
    const { vfi, vfs } = makeVfi([
      { path: 'content\\meshes\\dynamic\\test\\guy.model', data: sk.model }, { path: 'content\\meshes\\dynamic\\test\\body.mesh', data: sk.mesh },
      { path: 'content\\meshes\\dynamic\\test\\rig.skeleton', data: sk.skeleton }, { path: 'content\\motions\\test\\rig\\walk.motion', data: motion, compress: true },
      { path: 'content\\motions\\other\\x.motion', data: motion },
    ]);
    const s = new ViewerSession(createRegistry(allEngines), 'metro2033');
    await s.addArchives([file(vfi, 'content.vfi'), file(vfs, 'data.vfs0')]);
    const a = s.archives[0]!, m = (await s.loadModel([a.fileOf(a.lookup('meshes/dynamic/test/guy.model')!)]))!;
    // list: only the skeleton folder, data not read yet
    expect(s.motions.map((x) => x.name)).toEqual(['walk']);
    expect(s.motions[0]!.load).toBeTypeOf('function');
    const mo = await s.motions[0]!.load!();
    expect([mo.duration, mo.frames]).toEqual([2 / 30, 3]);
    const sk2 = m.skeleton!;
    sk2.pose(mo, 0, false);
    for (const v of sk2.skinV) v.forEach((x, k) => expect(x).toBeCloseTo(k % 5 === 0 ? 1 : 0, 3));
    sk2.pose(mo, 2 / 30, false);
    // root rose by 1; a_child is rotated 180° about Y: its X axis points to −X
    expect(sk2.worldV[0]![13]).toBeCloseTo(2, 3);
    const w = sk2.worldV[1]!;
    expect([w[0], w[2]].map((x) => +x!.toFixed(3) + 0)).toEqual([-1, 0]);
    expect(w[13]).toBeCloseTo(2, 3);
    // an animation of another skeleton is rejected
    await expect(m.loadMotions!(file(makeMotion(0x9999, 2, 1, [{ bone: 0, rot: [[0, 0, 0, 1]], pos: [[0, 0, 0]] }]), 'x.motion'))).rejects.toThrow(/другого скелета/);
  });

  it('карты _bump: нормали из высоты (альфа, Y как в DirectX), блик из зелёного', async () => {
    const { metroBumpMaps } = await import('../../4a/src/level');
    // 4×4: height grows to the right (along X), specular 200
    const rgba = new Uint8Array(64);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const o = (y * 4 + x) * 4; rgba[o + 1] = 200; rgba[o + 3] = [0, 85, 170, 255][x]!; }
    const r = metroBumpMaps({ width: 4, height: 4, rgba })!;
    const n = r.normal!.image.rgba!, sf = r.surface!.image.rgba!;
    // pixel (1, 1): rising to the right -> normal tilts left (X < 0.5), flat along Y
    expect(n[(1 * 4 + 1) * 4]).toBeLessThan(127);
    expect(Math.abs(n[(1 * 4 + 1) * 4 + 1]! - 128)).toBeLessThanOrEqual(1);
    expect(n[(1 * 4 + 1) * 4 + 2]).toBeGreaterThan(128);
    expect([sf[0], sf[2], sf[3]]).toEqual([255, 0, 200]);
    expect(sf[1]).toBe(Math.round((1 - 0.7 * 200 / 255) * 255));
  });
});

describe('4A Engine: Last Light и Redux', () => {
  it('.vfx Last Light: дерево папок (0x10), XOR-имена, QuickLZ, patch.vfx0 подменяет файлы', async () => {
    const { parseVfx, openVfx } = await import('../../4a/src/vfs');
    const { makeVfx } = await import('@gmvjs/test-utils/metro');
    const lvl = enc('level data '.repeat(20)), tex = new Uint8Array(64).fill(7);
    const base = makeVfx([{ path: 'content\\maps\\l01_jail\\level', data: lvl, compress: 'quicklz' }, { path: 'content\\textures\\floor\\floor_01.512c', data: tex }], false);
    expect(parseVfx(base.vfx).files.map((f) => f.path)).toEqual(['content\\maps\\l01_jail\\level', 'content\\textures\\floor\\floor_01.512c']);
    const patched = new Uint8Array(32).fill(9), patch = makeVfx([{ path: 'content\\textures\\floor\\floor_01.512c', data: patched }], false, ['patch.vfs0']);
    const reg = createRegistry(allEngines);
    expect((await reg.archiveFor(file(base.vfx, 'content.vfx')))?.id).toBe('4a-vfx');
    const a = await openVfx(file(base.vfx, 'content.vfx'), [file(base.vfs[0]!, 'content.vfs0'), file(patch.vfx, 'patch.vfx0'), file(patch.vfs[0]!, 'patch.vfs0')]);
    expect([a.kind, a.version, a.entries.map((e) => e.path)]).toEqual(['4a-vfx', 2013, ['maps/l01_jail/level', 'textures/floor/floor_01.512c']]);
    expect(await a.read(a.lookup('maps/l01_jail/level')!)).toEqual(lvl);
    expect(await a.read(a.lookup('textures/floor/floor_01.512c')!)).toEqual(patched);
  });

  it('.vfx Redux: уровни у пакетов, флаг папки 0x08, LZ4-блоки со ссылкой в предыдущий блок; уровень maps/2033/<имя>/level', async () => {
    const { parseVfx, openVfx } = await import('../../4a/src/vfs');
    const { makeVfx } = await import('@gmvjs/test-utils/metro');
    const half = enc('0123456789abcdefghij'), data = new Uint8Array([...half, ...half]);
    const r = makeVfx([{ path: 'content\\maps\\2033\\l01_hunter\\level', data, compress: 'lz4' }], true, ['content00.vfs0']);
    const v = parseVfx(r.vfx);
    expect([v.redux, v.packages[0]!.levels, v.files.length]).toEqual([true, ['2033\\l01_test'], 1]);
    const a = await openVfx(file(r.vfx, 'content.vfx'), [file(r.vfs[0]!, 'content00.vfs0')]);
    expect(await a.read(a.entries[0]!)).toEqual(data);
    const reg = createRegistry(allEngines);
    expect(reg.formats.find((f) => f.id === '4a-level')!.pathPattern!.test('maps/2033/l01_hunter/level')).toBe(true);
  });

  it('модель Last Light / Redux: LOD в 0x0f, встроенный скелет 0x18 (сопряжённые кватернионы)', async () => {
    const { makeLastLightModel } = await import('@gmvjs/test-utils/metro');
    const d = await readMetroModel(makeLastLightModel(), async () => null);
    expect([d.parts.length, d.parts[0]!.texture, d.bones!.map((b) => [b.name, b.parent]), d.skeletonCrc, d.motionFolders]).toEqual([1, 'wpn34\\wpn34_ak', [['root', ''], ['child', 'root']], 0xabcd, ['test/rig']]);
    const m = metroModelFromData(d, 'x.model');
    const sk = m.skeleton as unknown as { nodes: Array<{ name: string; offset: Float64Array }> };
    // world of child = root (0,1,0) + Ry(90°)·(1,0,0): X axis turns to −Z (column-major: column 0 = X axis)
    const inv = sk.nodes.find((n) => n.name === 'child')!.offset, rnd = (x: number) => Math.round(x * 1e5) / 1e5 + 0;
    expect([inv[0], inv[2], inv[8]].map(rnd)).toEqual([0, 1, -1]);
    expect(m.meshes[0]!.skinned).toBe(true);
  });

  it('анимации .m2: Redux (порядок байт по таблице, B-сплайн 2-й степени), Last Light (.m3 с полным блоком), дельта поверх позы', async () => {
    const { makeLastLightModel, makeM2 } = await import('@gmvjs/test-utils/metro');
    const m = metroModelFromData(await readMetroModel(makeLastLightModel(), async () => null), 'x.model');
    const load = m.meta!.metroLoadM2 as (u: Uint8Array, m3: Uint8Array | null, name: string) => import('@gmvjs/core/types').NodeMotion;
    const s = Math.SQRT1_2, near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 3));
    const tracks = [
      { bone: 0, rot: { times: [0, 0.5, 1], quats: [[0, 0, 0, 1], [0, s, 0, s], [0, 1, 0, 0]] }, pos: { times: [0, 0.5, 1], pos: [[0, 0, 0], [1, 0, 0], [2, 0, 0]] } },
      { bone: 1, rot: { one: [0, -s, 0, s] } },
    ];
    for (const redux of [true, false]) {
      const { m2, m3 } = makeM2({ redux, crc: 0xabcd, frames: 31, tracks, light: [{ bone: 0, rot: { one: [0, 0, 0, 1] } }] });
      const mo = load(m2, m3, 'walk');
      expect([mo.frames, mo.duration]).toEqual([31, 1]);
      const root = mo.chan.get(0)!, child = mo.chan.get(1)!;
      near(root.rot![0]![1], [1, 0, 0, 0]);
      near(root.rot![30]![1].map(Math.abs), [0, 0, 1, 0]);
      // quadratic B-spline: in the middle of the first span — the mean of the first two keys (control points), not the key itself
      near(root.pos![15]![1], [0.5, 0, 0]);
      near(root.pos![30]![1], [2, 0, 0]);
      // a constant rotation equal to the bone's own: ours is the conjugate, as in the skeleton
      near(child.rot![0]![1], [s, 0, s, 0]);
      if (!redux) expect(load(m2, null, 'walk').chan.get(0)!.rot!.length).toBe(1); // without .m3: the light copy
    }
    const delta = makeM2({ redux: true, crc: 0xabcd, frames: 1, flags: 0x40, tracks: [{ bone: 1, rot: { one: [0, 0, 0, 1] }, pos: { one: [0.25, 0, 0] } }] });
    const d = load(delta.m2, null, 'aim').chan.get(1)!;
    near(d.pos![0]![1], [1.25, 0, 0]);
    near(d.add!.pos![0]![1], [0.25, 0, 0]);
    near(d.rot![0]![1], [s, 0, s, 0]);
    expect(() => load(makeM2({ redux: true, crc: 0x1111, frames: 1, tracks }).m2, null, 'x')).toThrow(/другого скелета/);
    // the list from the archive: .m2 in the skeleton's folders, .m3 alongside
    const { m2, m3 } = makeM2({ redux: false, crc: 0xabcd, frames: 31, tracks });
    const ents = [{ path: 'motions/test/rig/walk.m2', data: m2 }, { path: 'motions/test/rig/walk.m3', data: m3! }, { path: 'motions/other/run.m2', data: m2 }];
    const arc = { entries: ents.map((e) => ({ path: e.path, size: e.data.length })), fileOf: (e: { path: string }) => new File([ents.find((x) => x.path === e.path)!.data as Uint8Array<ArrayBuffer>], e.path.split('/').pop()!) };
    const list = listMetroMotions(m, arc as never, '');
    expect(list.map((x) => x.name)).toEqual(['walk']);
    expect((await list[0]!.load!()).frames).toBe(31);
    const one = await m.loadMotions!(new File([m2 as Uint8Array<ArrayBuffer>], 'walk.m2'));
    expect((one[0] as import('@gmvjs/core/types').NodeMotion).chan.get(0)!.rot!.length).toBe(31);
  });

  it('скелет .skeleton.bin (Last Light / Redux): таблица строк, кости по 38 байт; модель берёт его, если нет .skeleton', async () => {
    const { makeSkeletonBin } = await import('@gmvjs/test-utils/metro');
    const s = Math.SQRT1_2;
    const sb = makeSkeletonBin(0x942b, 'test\\rig,test\\face', [{ name: 'a_child', parent: 'root', q: [0, -s, 0, s], t: [1, 0, 0] }, { name: 'root', parent: '', q: [0, 0, 0, 1], t: [0, 1, 0] }]);
    const info = parseMetroSkeletonBin(sb);
    expect([info.crc, info.motionFolders, info.bones.map((b) => [b.name, b.parent])]).toEqual([0x942b, ['test/rig', 'test/face'], [['a_child', 'root'], ['root', '']]]);
    const { model, mesh } = makeSkinnedModel(), files: Record<string, Uint8Array> = { 'dynamic/test/body.mesh': mesh, 'dynamic/test/rig.skeleton.bin': sb };
    const d = await readMetroModel(model, async (rel) => files[rel] ?? null);
    expect([d.missing, d.skeletonCrc, d.bones!.length]).toEqual([[], 0x942b, 2]);
    const sk = metroModelFromData(d, 'rig').skeleton!;
    sk.pose(null, 0, false);
    expect(Array.from(sk.worldV[1]!.subarray(12, 15))).toEqual([1, 1, 0]);
  });

  it('лицевые анимации: только кости под bip01_head, слоем поверх тела; база лица персонажа из чанка 0x22', async () => {
    const { makeSkeletonBin, makeM2 } = await import('@gmvjs/test-utils/metro');
    const { Bin } = await import('@gmvjs/test-utils/bin');
    const id = [0, 0, 0, 1];
    const sb = makeSkeletonBin(0x77, 'test\\rig', [
      { name: 'a_child', parent: 'root', q: id, t: [1, 0, 0] }, { name: 'root', parent: '', q: id, t: [0, 1, 0] },
      { name: 'bip01_head', parent: 'root', q: id, t: [0, 0.5, 0] }, { name: 'bn_jaw', parent: 'bip01_head', q: id, t: [0, 0, 0.1] },
    ]);
    const { model, mesh } = makeSkinnedModel();
    const face = new Bin().u16(1).cstr('face_idle_0').cstr('face_idle_x').toU8();
    const withFace = new Uint8Array([...model, ...new Bin().u32(0x22).u32(face.length).bytes(face).toU8()]);
    const files: Record<string, Uint8Array> = { 'dynamic/test/body.mesh': mesh, 'dynamic/test/rig.skeleton.bin': sb };
    const d = await readMetroModel(withFace, async (rel) => files[rel] ?? null);
    expect(d.faceMotions).toEqual([['face_idle_0', 'face_idle_x']]);
    const m = metroModelFromData(d, 'rig'), sk = m.skeleton as unknown as { nodes: Array<{ name: string }> };
    const jaw = sk.nodes.findIndex((n) => n.name === 'bn_jaw'), rootI = sk.nodes.findIndex((n) => n.name === 'root');
    expect([...(m.meta!.metroFaceBones as Set<number>)]).toEqual([jaw]);
    const mk = (z: number) => makeM2({ redux: true, crc: 0x77, frames: 1, tracks: [{ bone: 1, pos: { one: [0, 2, 0] } }, { bone: 3, pos: { one: [0, 0, z] } }] }).m2;
    // a face animation drops the stale body tracks and is a layer over the face bones
    const one = (await m.loadMotions!(new File([mk(0.2) as Uint8Array<ArrayBuffer>], 'face_idle_x.m2')))[0] as import('@gmvjs/core/types').NodeMotion;
    expect([...one.chan.keys()]).toEqual([jaw]);
    expect([...(one.asLayer!(one).mask ?? [])]).toEqual([jaw]);
    const body = (await m.loadMotions!(new File([mk(0.2) as Uint8Array<ArrayBuffer>], 'walk.m2')))[0] as import('@gmvjs/core/types').NodeMotion;
    expect([...body.chan.keys()].sort()).toEqual([rootI, jaw].sort());
    const ents = [{ path: 'motions/test/rig/walk.m2', data: mk(0) }, { path: 'motions/test/rig/face_idle_0.m2', data: mk(0.3) }, { path: 'motions/test/rig/face_idle_x.m2', data: mk(0.4) }];
    const arc = { entries: ents.map((e) => ({ path: e.path, size: e.data.length })), fileOf: (e: { path: string }) => new File([ents.find((x) => x.path === e.path)!.data as Uint8Array<ArrayBuffer>], e.path.split('/').pop()!) };
    const list = listMetroMotions(m, arc as never, '');
    expect(list.map((x) => x.name)).toEqual(['face_idle_0', 'face_idle_x', 'walk']);
    const walk = list[2]!;
    expect([walk.layerPool!.map((x) => x.name), walk.layerAuto]).toEqual([['face_idle_0', 'face_idle_x'], ['face_idle_0']]);
    expect(list[0]!.layerPool).toBeUndefined();
    // the generic face_idle_0 as a layer is the character's own face_idle_x
    const base = (await walk.layerPool![0]!.load!()) as import('@gmvjs/core/types').NodeMotion;
    expect([base.name, base.chan.get(jaw)!.pos![0]![1][2]]).toEqual(['face_idle_0', expect.closeTo(0.4, 5)]);
    expect(((await list[0]!.load!()) as import('@gmvjs/core/types').NodeMotion).chan.get(jaw)!.pos![0]![1][2]).toBeCloseTo(0.3, 5);
    const loaded = (await walk.load!()) as import('@gmvjs/core/types').NodeMotion;
    expect(loaded.layerAuto).toEqual(['face_idle_0']);
  });

  it('Crunch: DXT1-блок из палитр конечных точек и селекторов', async () => {
    const { crunchDecode, isCrunch } = await import('@gmvjs/codecs');
    const { makeCrunchDxt1 } = await import('@gmvjs/test-utils/metro');
    const lin = [0, 1, 2, 3, 3, 2, 1, 0, 0, 0, 3, 3, 1, 1, 2, 2], crn = makeCrunchDxt1([31, 0, 0], [0, 63, 31], lin);
    expect(isCrunch(crn)).toBe(true);
    const { info, levels } = crunchDecode(crn);
    expect([info.format, info.width, info.levels]).toEqual(['DXT1', 4, 1]);
    const dv = new DataView(levels[0]!.buffer);
    expect(dv.getUint32(0, true)).toBe((0 | (0 << 5) | (31 << 11)) | ((31 | (63 << 5) | (0 << 11)) << 16) >>> 0);
    const FROM = [0, 2, 3, 1];
    expect(dv.getUint32(4, true)).toBe(lin.reduce((v, s, k) => v | (FROM[s]! << (k * 2)), 0) >>> 0);
  });
});
