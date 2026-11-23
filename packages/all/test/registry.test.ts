import { describe, expect, it } from 'vitest';
import { createRegistry, defineEngine, Registry, type EnginePlugin, type GamePreset } from '@gmvjs/core';
import { allEngines } from '../src/index';
import { file, vfile } from '@gmvjs/test-utils/bin';
import { makeMd2, makePak } from '@gmvjs/test-utils/fixtures';
import { makeZip } from '@gmvjs/test-utils/zip';

const reg = createRegistry(allEngines);
const enc = (s: string) => new TextEncoder().encode(s);
const head = (magic: string, extra: number[] = []) => new Uint8Array([...enc(magic), ...extra, ...new Array(64).fill(0)]);

describe('целостность реестра', () => {
  it('id уникальны, пресеты ссылаются на существующие форматы', () => {
    expect(new Set(reg.formats.map((f) => f.id)).size).toBe(reg.formats.length);
    expect(new Set(reg.games.map((g) => g.id)).size).toBe(reg.games.length);
    for (const g of reg.games) {
      expect(g.formats.length, g.id).toBeGreaterThan(0);
      for (const f of g.formats) expect(reg.format(f), `${g.id} -> ${f}`).toBeDefined();
      expect(reg.presetExtensions(g).length + g.formats.filter((f) => reg.format(f)?.pathPattern).length, g.id).toBeGreaterThan(0); // extensions or a path pattern (4A levels, MudRunner cache)
    }
    for (const f of reg.formats) {
      expect(f.extensions.length + (f.pathPattern ? 1 : 0), f.id).toBeGreaterThan(0); // extension or path pattern
      for (const e of f.extensions) expect(e).toBe(e.toLowerCase());
    }
  });
  it('порядок пресетов как в прежнем списке', () => {
    expect(reg.games.slice(0, 3).map((g) => g.id)).toEqual(['stalker-soc', 'stalker-cs', 'stalker-cop']);
    expect(reg.games.map((g) => g.id)).toEqual(expect.arrayContaining(['fo3', 'gtasa', 'quake', 'doom3', 'source', 'source2', 'cod', 'nfs34', 'cryengine', 'assimp-auto', 'gltf']));
    expect(reg.games.at(-1)!.id).toBe('other');
  });
  it('повторный id плагина — ошибка, удаление движка', () => {
    const r = new Registry();
    const e = defineEngine({ id: 'x', title: 'X', formats: [{ id: 'f', title: 'F', engine: 'x', extensions: ['f'], load: async () => { throw new Error(); } }] });
    r.use(e);
    expect(() => r.use(defineEngine({ id: 'y', title: 'Y', formats: e.formats }))).toThrow(/уже зарегистрирован/);
    r.remove('x');
    expect(r.formats).toHaveLength(0);
  });
});

describe('автоопределение формата', () => {
  it('.mdl: Quake (IDPO) против GoldSrc / Source (IDST)', async () => {
    expect((await reg.detect(vfile(head('IDPO', [6, 0, 0, 0]), 'player.mdl')))!.format.id).toBe('idtech-mdl');
    expect((await reg.detect(vfile(head('IDST', [10, 0, 0, 0]), 'scientist.mdl')))!.format.id).toBe('goldsrc-mdl');
    expect((await reg.detect(vfile(head('IDST', [48, 0, 0, 0]), 'barrel.mdl')))!.format.id).toBe('source-mdl');
  });
  it('.nif и .bsa: Gamebryo (Fallout 3/NV) против Creation (Skyrim) — по bsver и версии архива', async () => {
    const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];
    const nif = (bsver: number) => head('Gamebryo File Format, Version 20.2.0.7\n', [...u32(0x14020007), 1, ...u32(bsver ? 12 : 0), ...u32(1), ...u32(bsver)]);
    expect((await reg.detect(vfile(nif(34), 'pipboy.nif')))!.format.id).toBe('gamebryo-nif');
    expect((await reg.detect(vfile(nif(83), 'ironsword.nif')))!.format.id).toBe('creation-nif');
    expect((await reg.detect(vfile(nif(100), 'ironsword.nif')))!.format.id).toBe('creation-nif');
    const only = (await import('../src/index')).gamebryoEngine; // without Creation, Gamebryo reads Skyrim NIFs
    expect((await createRegistry([only]).detect(vfile(nif(83), 'a.nif')))!.format.id).toBe('gamebryo-nif');
    const bsa = (v: number) => file(head('BSA\0', u32(v)), 'meshes.bsa');
    expect((await reg.archiveFor(bsa(104)))?.id).toBe('bsa');
    expect((await reg.archiveFor(bsa(105)))?.id).toBe('creation-bsa');
  });
  it('версии движков по заголовку: P3D (ODOL v67 / v68), CGF (CryTek / CrCh)', async () => {
    const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];
    expect((await reg.detect(vfile(head('ODOL', u32(60)), 'm.p3d')))!.format.id).toBe('rv3-p3d');
    expect((await reg.detect(vfile(head('ODOL', u32(73)), 'm.p3d')))!.format.id).toBe('rv4-p3d');
    expect((await reg.detect(vfile(head('CryTek'), 'm.cgf')))!.format.id).toBe('cry1-cgf');
    expect((await reg.detect(vfile(head('CrCh'), 'm.cgf')))!.format.id).toBe('cry3-cgf');
    expect((await reg.detect(vfile(head('ACTRHEAD'), 'm.psk'), ['unreal4-psk']))!.format.id).toBe('unreal4-psk');
  });
  it('без расширения — по сигнатуре', async () => {
    const d = await reg.detect(file(makeMd2(), 'mystery'));
    expect(d!.format.id).toBe('idtech-md2');
    expect(d!.confidence).toBeGreaterThan(0.9);
  });
  it('сигнатура не совпала — формат исключается', async () => {
    expect(await reg.detect(file(enc('not a model at all'), 'x.fce'))).toBeNull();
    // .md2 without IDP2: the native loader is excluded, the assimp bridge remains
    const d = await reg.detect(file(enc('not a model at all'), 'x.md2'));
    expect(d!.format.id).toBe('assimp');
    expect(d!.candidates.map((c) => c.format.id)).not.toContain('idtech-md2');
  });
  it('.dae: предпочтение пресета (HPL против assimp)', async () => {
    const f = vfile(enc('<?xml version="1.0"?><COLLADA>'), 'barrel.dae');
    expect((await reg.detect(f, ['hpl2-dae']))!.format.id).toBe('hpl2-dae');
    expect((await reg.detect(f, ['assimp']))!.format.id).toBe('assimp');
  });
  it('запись архива с одним кандидатом тоже проверяется по сигнатуре (Doom 3 .skin — не CryEngine)', async () => {
    expect(await reg.detect(vfile(enc('skin skins/elevator_door_dirty {\r\n'), 'skins.skin'))).toBeNull();
  });
  it('неизвестное расширение без сигнатуры', async () => {
    expect(await reg.detect(file(enc('hello'), 'readme.txt'))).toBeNull();
  });
});

describe('архивы и кодеки', () => {
  it('.pak: PACK (Quake) или ZIP (CryEngine)', async () => {
    expect((await reg.archiveFor(file(makePak({ a: enc('x') }), 'pak0.pak')))!.id).toBe('pak');
    expect((await reg.archiveFor(file(makeZip({ a: 'x' }), 'GameData.pak')))!.id).toBe('zip');
  });
  it('.pak с неузнанным началом — запасной вариант ZIP (как в v11)', async () => {
    expect((await reg.archiveFor(file(new Uint8Array([1, 2, 3, 4, 5]), 'odd.pak')))!.id).toBe('zip');
  });
  it('классификация файлов', () => {
    expect(reg.isArchive('gta3.dir')).toBe(true);
    expect(reg.isArchive('Meshes.BSA')).toBe(true);
    expect(reg.isImage('x.vtf')).toBe(true);
    expect(reg.isImage('x.png')).toBe(true);
    expect(reg.isImage('x.ogf')).toBe(false);
    expect(reg.dictionaryFor('infernus.txd')?.id).toBe('txd');
  });
});

describe('срезы движков по играм (pickGames) — подпути пакетов', () => {
  it('срез: пресеты игры и их форматы, архивы и выгрузка — все', async () => {
    const { xrayV1Engine, source1Engine } = await import('../src/index');
    const { pickGames } = await import('@gmvjs/core');
    const cop = pickGames(xrayV1Engine, 'stalker-cop');
    expect(cop.id).toBe('xray-v1');
    expect(cop.games!.map((g) => g.id)).toEqual(['stalker-cop']);
    expect(cop.archives).toEqual(xrayV1Engine.archives);
    expect(cop.exporters).toEqual(xrayV1Engine.exporters);
    const vtmb = pickGames(source1Engine, 'vtmb');
    expect(vtmb.formats!.map((f) => f.id).sort()).toEqual(['source-bsp', 'source-mdl']);
    expect(() => pickGames(xrayV1Engine, 'nope')).toThrow(/nope/);
  });

  it('два среза одного движка в реестре объединяются; срез среза берёт игры из полного движка', async () => {
    const { xrayV1Engine } = await import('../src/index');
    const { pickGames } = await import('@gmvjs/core');
    const r = createRegistry([pickGames(xrayV1Engine, 'stalker-cop'), pickGames(xrayV1Engine, 'stalker-soc')]);
    expect(r.games.map((g) => g.id).sort()).toEqual(['stalker-cop', 'stalker-soc']);
    expect(r.engines.filter((e) => e.id === 'xray-v1')).toHaveLength(1);
    expect(pickGames(pickGames(xrayV1Engine, 'stalker-cop'), 'stalker-cs').games!.map((g) => g.id)).toEqual(['stalker-cs']);
  });

  it('срез после полного движка ничего не меняет; CS2: срез source2 + VPK из source1', async () => {
    const { source1Engine, source2Engine } = await import('../src/index');
    const cs2 = await import('@gmvjs/source2/cs2');
    const r = createRegistry([source1Engine, source2Engine, ...cs2.engines]);
    expect(r.game('vtmb')).toBeTruthy();
    expect(r.game('source2')).toBeTruthy();
    const alone = createRegistry(cs2.engines);
    expect(alone.games.map((g) => g.id)).toEqual(['cs2']);
    expect(alone.archives.map((a) => a.id)).toContain('vpk');
    expect(alone.presetAvailable(alone.game('cs2')!)).toBe(true);
  });

  it('пресет-мост с форматом другого движка без него недоступен, но реестр не ломается', async () => {
    const { source1Engine, source2Engine, assimpEngine } = await import('../src/index');
    const r = createRegistry([source1Engine, source2Engine]);
    const s2 = r.game('source2')!;
    expect(r.presetAvailable(s2)).toBe(false);
    expect(r.presetAvailable(r.game('vtmb')!)).toBe(true);
    expect(createRegistry([source2Engine, assimpEngine]).presetAvailable(s2)).toBe(true);
  });

  it('английские тексты приходят из подключённого движка', async () => {
    const { fourAEngine } = await import('../src/index');
    const { presetText, setLocale } = await import('@gmvjs/core');
    const r = createRegistry([fourAEngine]);
    setLocale('en');
    try { expect(presetText(r.game('metro2033')!).group).toBe('Games'); } finally { setLocale('ru'); }
  });
});

describe('подпути игр (@gmvjs/<движок>/<игра>)', () => {
  it('у каждого пресета игры есть подпуть пакета; подпуть — движок с одной игрой', async () => {
    const { readdirSync, readFileSync, existsSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const root = resolve(__dirname, '../..');
    const subs: string[] = [];
    for (const d of readdirSync(root)) {
      const f = resolve(root, d, 'package.json');
      if (!existsSync(f)) continue;
      const j = JSON.parse(readFileSync(f, 'utf8')) as { name: string; exports: Record<string, Record<string, string>> };
      for (const [k, v] of Object.entries(j.exports)) if (/\/games\//.test(v['gmv-source'] ?? '')) subs.push(j.name + k.slice(1));
    }
    expect(subs.length).toBeGreaterThan(40);
    const covered = new Set<string>();
    for (const spec of subs) {
      const m = (await import(/* @vite-ignore */ spec)) as { engine?: EnginePlugin; preset?: GamePreset; exporter?: unknown };
      if (spec === '@gmvjs/xray-v1/sdk') { expect(m.exporter, spec).toBeDefined(); continue; }
      expect(m.engine!.games, spec).toHaveLength(1);
      expect(m.preset!.id).toBe(m.engine!.games![0]!.id);
      expect(spec.split('/')[1], spec).toBe(m.engine!.id);
      covered.add(m.preset!.id);
      expect(createRegistry([m.engine!]).game(m.preset!.id), spec).toBeDefined();
    }
    const all = allEngines.flatMap((e) => (e.id === 'assimp' ? [] : (e.games ?? []).map((g) => g.id)));
    expect(all.filter((id) => !covered.has(id))).toEqual([]);
  });
});
