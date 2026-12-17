import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { allEngines } from '../src/index';
import { file } from '@gmvjs/test-utils/bin';
import { MD5ANIM, MD5MESH, makeCastAnim, makeCastModel, makeDdsDxt1, makeDff, makeImgV2, makeMd2, makePak, makeQuakeMdl, makeTxd } from '@gmvjs/test-utils/fixtures';
import { makeZip } from '@gmvjs/test-utils/zip';

const enc = (s: string) => new TextEncoder().encode(s);
const u8 = (b: ArrayBuffer) => new Uint8Array(b);
function newSession(preset?: string) {
  const s = new ViewerSession(createRegistry(allEngines), preset);
  const log: string[] = [];
  s.on('status', (e) => log.push((e.error ? '!' : '') + e.text));
  return { s, log };
}

describe('ViewerSession', () => {
  beforeAll(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  it('пресет по умолчанию и неизвестный id', () => {
    expect(newSession().s.preset.id).toBe('stalker-soc');
    expect(newSession('nope').s.preset.id).toBe('stalker-soc');
    expect(newSession('doom3').s.preset.id).toBe('doom3');
  });

  it('образ / архив игры как папка: .zip игры → вложенный pak и образ .iso внутри открываются, «Все файлы» видит всё', async () => {
    const pal = new Uint8Array(768);
    const { s } = newSession('quake');
    const pak = makePak({ 'gfx/palette.lmp': pal, 'progs/ogre.mdl': u8(makeQuakeMdl()) });
    const inner = makeZip({ 'readme.txt': 'hi' }, false);
    await s.addFiles([file(makeZip({ 'Quake/id1/pak0.pak': u8(pak), 'Quake/extra.zip': inner, 'Quake/quake.exe': 'MZ' }), 'quake-cd.zip')]);
    expect(s.archives.map((a) => a.kind)).toEqual(['zip', 'pak', 'zip']);
    expect(s.archiveModels().items.map((i) => i.entry.path)).toEqual(['progs/ogre.mdl']);
    const all = s.allEntries();
    expect(all.total).toBe(6);
    expect(all.items.filter((i) => s.isModelEntry(i)).map((i) => i.entry.path)).toEqual(['progs/ogre.mdl']);
    expect(new TextDecoder().decode(await s.readEntry(s.allEntries('readme').items[0]!))).toBe('hi');
    expect(s.allEntries('PAK0').total).toBe(1);
    // the button "Disc image / installer…": images, archives of a game, not game archives (.pak/.pk3)
    const ce = s.registry.containerExtensions();
    expect(ce).toEqual(expect.arrayContaining(['iso', 'bin', 'cue', 'zip']));
    expect(ce).not.toContain('pk3');
  });

  it('архив 7z: LZMA, LZMA2+BCJ, BCJ2, Delta, тома .7z.001…; игра в .7z открывается как папка', async () => {
    const { SEVENZIP_SAMPLES: S, makeSevenZipSource, makeSevenZipStore } = await import('@gmvjs/test-utils/sevenzip');
    const { openSevenZip, joinVolumes } = await import('@gmvjs/core/archives/sevenzip');
    const src = makeSevenZipSource();
    for (const name of ['bcj2.7z', 'lzma2bcj.7z', 'delta.7z', 'game.7z']) {
      const a = await openSevenZip(file(S[name]!, name));
      expect(a.entries.map((e) => e.path).sort()).toEqual(Object.keys(src).sort());
      for (const e of [...a.entries].reverse()) expect(await a.read(e)).toEqual(src[e.path]);
    }
    const vols = ['vol.7z.001', 'vol.7z.002', 'vol.7z.003', 'vol.7z.004'].map((n) => file(S[n]!, n));
    const joined = joinVolumes(vols[0]!, vols.slice(1).reverse());
    expect(joined.size).toBe(vols.reduce((a, v) => a + v.size, 0));
    const va = await openSevenZip(joined);
    expect(await va.read(va.lookup('game/data/code.exe')!)).toEqual(src['game/data/code.exe']);
    // the session: a game packed in .7z — the .pak inside is mounted, the model is found
    const { s } = newSession('quake');
    expect(s.registry.containerExtensions()).toEqual(expect.arrayContaining(['7z', '001']));
    const pak = makePak({ 'gfx/palette.lmp': new Uint8Array(768), 'progs/ogre.mdl': u8(makeQuakeMdl()) });
    await s.addFiles([file(makeSevenZipStore({ 'Quake/id1/pak0.pak': u8(pak), 'Quake/readme.txt': enc('hi') }), 'quake.7z')]);
    expect(s.archives.map((a) => a.kind)).toEqual(['7z', 'pak']);
    expect(s.archiveModels().items.map((i) => i.entry.path)).toEqual(['progs/ogre.mdl']);
  });

  it('архив RAR: RAR 5 и RAR 4, PPMd, фильтры, непрерывные архивы и тома, имена Unicode; игра в .rar открывается как папка', async () => {
    const { RAR_SAMPLES: R, makeRarStore } = await import('@gmvjs/test-utils/rar');
    const { openRar, rarVolumes } = await import('@gmvjs/core/archives/rar');
    const crcOf = (u: Uint8Array) => { let c = 0xffffffff; for (const b of u) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; };
    // every compressed file is checked against the CRC32 stored in the archive: a wrong byte gives an error
    const readAll = async (a: Awaited<ReturnType<typeof openRar>>) => { const m: Record<string, number> = {}; for (const e of a.entries) m[e.path] = (await a.read(e)).length; return m; };
    const solid = await openRar([file(R['solid5.rar']!, 'solid5.rar')]);
    expect(solid.version).toBe(5);
    expect(await readAll(solid)).toEqual({ 'test.bin': 1200, 'test1.bin': 4096, 'test2.bin': 4096, 'test3.bin': 4096, 'test4.bin': 4096, 'test5.bin': 4096, 'test6.bin': 4096 });
    // solid: reading backwards restarts the run, reading forwards continues it
    const t6 = await solid.read(solid.lookup('test6.bin')!), t1 = await solid.read(solid.lookup('test1.bin')!);
    expect(crcOf(t6)).not.toBe(crcOf(t1));
    const vols = ['vol5.part03.rar', 'vol5.part01.rar', 'vol5.part04.rar', 'vol5.part02.rar'].map((n) => file(R[n]!, n));
    const chain = rarVolumes(vols[2]!, vols);
    expect(chain.map((v) => v.name)).toEqual(['vol5.part01.rar', 'vol5.part02.rar', 'vol5.part03.rar', 'vol5.part04.rar']);
    const va = await openRar(chain);
    expect((await readAll(va))['elf-linux-armv7-ls']).toBe(90808);
    await expect(openRar([vols[1]!]).then((a) => a.read(a.lookup('elf-linux-armv7-ls')!))).rejects.toThrow(/обрываются|контрольная сумма|распаковано/);
    const best = await openRar([file(R['best4.rar']!, 'best4.rar')]);
    expect(best.version).toBe(4);
    const html = new TextDecoder().decode(await best.read(best.lookup('testdir/libarchiveaddingtest.html')!));
    expect(html).toMatch(/<html|<HTML/);
    expect(new TextDecoder().decode(await best.read(best.lookup('testdir/test.txt')!))).toBe('test text document\r\n');
    const exe = await openRar([file(R['filter4.rar']!, 'filter4.rar')]);
    const bin = await exe.read(exe.lookup('bsdcat.exe')!);
    expect(bin.length).toBe(204288);
    expect(String.fromCharCode(bin[0]!, bin[1]!)).toBe('MZ');
    const uni = await openRar([file(R['unicode4.rar']!, 'unicode4.rar')]);
    expect(uni.entries.map((e) => e.path)).toEqual(['表だよ/新しいフォルダ/新規テキスト ドキュメント.txt', '表だよ/漢字長いファイル名long-filename-in-漢字.txt', 'abcdefghijklmnopqrsテスト.txt']);
    // stored archives of both versions
    for (const v of [4, 5] as const) {
      const a = await openRar([file(makeRarStore({ 'dir/a.txt': enc('hello'), 'b.bin': new Uint8Array([1, 2, 3]) }, v), 's.rar')]);
      expect(a.version).toBe(v);
      expect(new TextDecoder().decode(await a.read(a.lookup('dir/a.txt')!))).toBe('hello');
    }
    // the session: a game packed in .rar — the .pak inside is mounted, the model is found
    const { s } = newSession('quake');
    expect(s.registry.containerExtensions()).toEqual(expect.arrayContaining(['rar', 'r00']));
    const pak = makePak({ 'gfx/palette.lmp': new Uint8Array(768), 'progs/ogre.mdl': u8(makeQuakeMdl()) });
    await s.addFiles([file(makeRarStore({ 'Quake/id1/pak0.pak': u8(pak), 'Quake/readme.txt': enc('hi') }), 'quake.rar')]);
    expect(s.archives.map((a) => a.kind)).toEqual(['rar', 'pak']);
    expect(s.archiveModels().items.map((i) => i.entry.path)).toEqual(['progs/ogre.mdl']);
  });

  it('установщик Inno Setup: файлы из .exe и из setup-1.bin…, фильтр x86, контрольные суммы; игра в установщике открывается как папка', async () => {
    const { makeInnoSetup } = await import('@gmvjs/test-utils/inno');
    const { openInnoSetup } = await import('@gmvjs/core/archives/inno');
    const code: number[] = [];
    for (let i = 0; i < 4000; i++) code.push(0x55, 0xe8, i & 255, (i >> 8) & 255, 0, 0, 0xe9, 0xfc, 0xff, 0xff, 0xff, 0xc3);
    const src: Record<string, Uint8Array> = {
      '{app}\\readme.txt': enc('Inno test '.repeat(500)),
      '{app}\\data\\table.bin': Uint8Array.from({ length: 70000 }, (_, i) => (i * 7) & 255),
      '{app}\\game.exe': Uint8Array.from(code),
      '{tmp}\\helper.dll': new Uint8Array(0),
    };
    const paths = ['app/readme.txt', 'app/data/table.bin', 'app/game.exe', 'tmp/helper.dll'];
    for (const sliceSize of [0, 9000]) {
      const { exe, slices } = await makeInnoSetup(src, sliceSize ? { sliceSize } : {});
      const sl = Object.entries(slices).map(([n, u]) => file(u, n));
      if (sliceSize) expect(sl.length).toBeGreaterThan(2);
      const a = (await openInnoSetup(file(exe, 'setup.exe'), sl))!;
      expect(a.entries.map((e) => e.path)).toEqual(paths);
      const vals = Object.values(src);
      // read backwards (restarts the chunk) and forwards (continues it)
      for (const i of [2, 1, 0, 1, 3]) expect(await a.read(a.entries[i]!)).toEqual(vals[i]);
      if (sliceSize) await expect(openInnoSetup(file(exe, 'setup.exe'), sl.slice(0, 1)).then((x) => x!.read(x!.entries[1]!))).rejects.toThrow(/setup-2\.bin/);
    }
    // a damaged byte is caught by the checksum
    const { exe } = await makeInnoSetup({ '{app}\\a.txt': enc('abcdef'.repeat(100)) });
    const bad = exe.slice();
    bad[bad.length - 300] ^= 1;
    const ba = (await openInnoSetup(file(bad, 'setup.exe')))!;
    await expect(ba.read(ba.entries[0]!)).rejects.toThrow(/контрольная сумма|zlib|data|incorrect/i);
    // an .exe that is not an installer gives nothing
    expect(await openInnoSetup(file(new Uint8Array([0x4d, 0x5a, ...new Array(200).fill(0)]), 'game.exe'))).toBeNull();
    // the session: a game installer — the .pak inside is mounted, the model is found
    const { s } = newSession('quake');
    expect(s.registry.containerExtensions()).toEqual(expect.arrayContaining(['exe']));
    const pak = makePak({ 'gfx/palette.lmp': new Uint8Array(768), 'progs/ogre.mdl': u8(makeQuakeMdl()) });
    const inst = await makeInnoSetup({ '{app}\\id1\\pak0.pak': u8(pak), '{app}\\quake.exe': enc('MZ') }, { sliceSize: 4000, name: 'setup_quake' });
    await s.addFiles([file(inst.exe, 'setup_quake.exe'), ...Object.entries(inst.slices).map(([n, u]) => file(u, n))]);
    expect(s.archives.map((x) => x.kind)).toEqual(['inno', 'pak']);
    expect(s.archiveModels().items.map((i) => i.entry.path)).toEqual(['progs/ogre.mdl']);
  });

  it('clearResources: закрывает архивы, папки, спутники и текстуры — ресурсы игр не смешиваются', async () => {
    const pal = new Uint8Array(768);
    const { s, log } = newSession('quake');
    let events = 0;
    s.on('archives', () => events++);
    await s.addFiles([file(makePak({ 'gfx/palette.lmp': pal, 'progs/ogre.mdl': u8(makeQuakeMdl()) }), 'pak0.pak')]);
    s.addFolder([file(enc('x'), 'a.txt')]);
    s.addTextures([file(makeDdsDxt1(4, 4), 'wall.dds')]);
    expect(s.archives).toHaveLength(2);
    expect(s.textures.find('wall')).not.toBeNull();
    s.clearResources();
    expect(s.archives).toHaveLength(0);
    expect(s.companions).toHaveLength(0);
    expect(s.archiveModels().total).toBe(0);
    expect(s.textures.find('wall')).toBeNull();
    expect(events).toBe(3);
    expect(log.at(-1)).toMatch(/очищены/);
  });

  it('модель другого формата переключает пресет', async () => {
    const { s } = newSession('stalker-soc'), presets: string[] = [];
    s.on('preset', (p) => presets.push(p.id));
    const m = await s.loadModel([file(makeMd2(), 'tris.md2')]);
    expect(m).not.toBeNull();
    expect(presets).toEqual(['quake2']);
    expect(s.motions[0]!.source).toBe('model');
  });

  it('Quake: палитра и модель из PAK, модель — из списка архива', async () => {
    const pal = new Uint8Array(768);
    pal.set([9, 8, 7], 3);
    const { s } = newSession('quake');
    await s.addFiles([file(makePak({ 'gfx/palette.lmp': pal, 'progs/ogre.mdl': u8(makeQuakeMdl()) }), 'pak0.pak')]);
    const { items, total } = s.archiveModels();
    expect(total).toBe(1);
    await s.openEntry(items[0]!);
    expect(s.model!.info.join()).toMatch(/palette\.lmp/);
    const tex = await s.resolveTexture(0);
    expect(tex.ok).toBe(true);
    expect(Array.from(tex.image!.rgba!.subarray(0, 3))).toEqual([9, 8, 7]);
  });

  it('Doom 3: pk4 — материал .mtr -> текстура, анимации из папки модели', async () => {
    const pk4 = makeZip({
      'models/test/test.md5mesh': MD5MESH,
      'models/test/idle.md5anim': MD5ANIM,
      'models/test/walk.md5anim': MD5ANIM,
      'materials/test.mtr': 'models/test/skin { diffusemap models/test/skin_d.tga }',
      'models/test/skin_d.dds': u8(makeDdsDxt1()),
    });
    const { s } = newSession('doom3');
    await s.addArchives([file(pk4, 'pak000.pk4')]);
    const items = s.archiveModels().items.filter((i) => i.entry.path.endsWith('.md5mesh'));
    await s.openEntry(items[0]!);
    expect(s.motions.map((m) => m.name).sort()).toEqual(['idle', 'walk']);
    const t = await s.resolveTexture(0);
    expect(t.label).toBe('4×4');
  });

  it('GTA SA: DFF из IMG, одноимённый TXD подхватывается', async () => {
    const img = makeImgV2({ 'infernus.dff': u8(makeDff()), 'infernus.txd': u8(makeTxd()) });
    const { s, log } = newSession('gtasa');
    await s.addArchives([file(img, 'gta3.img')]);
    await s.openEntry(s.archiveModels().items.find((i) => i.entry.path === 'infernus.dff')!);
    expect(log.some((l) => /TXD infernus\.txd: текстур 1/.test(l))).toBe(true);
    const t = await s.resolveTexture(0);
    expect([t.ok, t.label]).toEqual([true, '1×1']);
  });

  it('Cast: файл анимации через «модель» добавляется как анимация', async () => {
    const { s } = newSession('cod');
    await s.addFiles([file(makeCastModel(), 'gun.cast')]);
    await s.addFiles([file(makeCastAnim(), 'fire.cast')]);
    expect(s.motions.map((m) => [m.name, m.source])).toEqual([['fire', 'fire.cast']]);
  });

  it('ошибка загрузки сохраняет lastFailure для диагностики', async () => {
    const { s, log } = newSession('quake2');
    const bad = new Uint8Array(makeMd2());
    new DataView(bad.buffer).setInt32(4, 7, true); // version 7 instead of 8: the signature matches, the loader refuses
    await s.loadModel([file(bad, 'broken.md2')]);
    expect(log.at(-1)).toMatch(/^!Ошибка: Не MD2/);
    expect(s.lastFailure?.format).toBe('idtech-md2');
  });

  it('ручная текстура для меша и папка с текстурами', async () => {
    const { s } = newSession('quake2');
    await s.loadModel([file(makeMd2(), 'tris.md2')]);
    expect((await s.resolveTexture(0)).label).toBe('нет файла');
    s.addTextures([file(makeDdsDxt1(8, 8), 'skin.dds', 'q2/models/test/skin.dds')]);
    expect((await s.resolveTexture(0)).label).toBe('8×8');
    expect(s.textures.find('Data\\Models\\Test\\skin.dds')?.name).toBe('skin.dds');
    s.setTextureOverride(0, file(makeDdsDxt1(16, 16), 'other.dds'));
    expect((await s.resolveTexture(0)).label).toBe('16×16');
  });

  it('«Папка игры»: Source-модель без .vvd — понятная ошибка', async () => {
    const { s, log } = newSession('source');
    const mdl = new Uint8Array(408);
    mdl.set(enc('IDST'));
    new DataView(mdl.buffer).setInt32(4, 48, true);
    s.addFolder([file(mdl, 'barrel.mdl', 'hl2/models/barrel.mdl')]);
    await s.openEntry(s.archiveModels().items[0]!);
    expect(log.at(-1)).toMatch(/barrel\.vvd/);
  });

  it('большая «Папка игры»: индекс кусками с прогрессом, результат как у синхронного; загрузка модели — с прогрессом', async () => {
    const { s } = newSession('quake2'), prog: Array<string | null> = [];
    s.on('progress', (p) => prog.push(p ? `${p.text}|${p.done ?? ''}/${p.total ?? ''}` : null));
    const files = Array.from({ length: 12001 }, (_, i) => file(new Uint8Array(4), `f${i}.txt`, `game/d${i % 7}/f${i}.txt`));
    files.push(file(makeMd2(), 'tris.md2', 'game/models/tris.md2'));
    const a = await s.addFolderAsync(files);
    expect(a.entries.length).toBe(12002);
    expect(a.lookup('models/tris.md2')).not.toBeNull();
    const steps = prog.filter((p) => p?.includes('/12002'));
    expect(steps.length).toBeGreaterThanOrEqual(3); // 0, 5000, 10000, 12002
    expect(steps.at(-1)).toMatch(/12002\/12002$/);
    expect(prog.at(-1)).toBeNull();
    prog.length = 0;
    await s.openEntry(s.archiveModels().items[0]!);
    expect(s.model).not.toBeNull();
    expect(prog[0]).toMatch(/tris\.md2/);
    expect(prog.at(-1)).toBeNull();
  });

  it('модель + анимация чужой игры в одном броске: анимация не теряется', async () => {
    const { s } = newSession('skyrimse');
    await s.addFiles([file(MD5MESH, 'guy.md5mesh'), file(MD5ANIM, 'run.md5anim')]);
    expect(s.preset.id).toBe('doom3');
    expect(s.motions.map((m) => m.name)).toEqual(['run']);
  });

  it('assimp-файл переключает на пресет, принимающий это расширение', async () => {
    const { s } = newSession('stalker-soc');
    const p = s.registry.presetForFormat('assimp', 'box.fbx');
    expect(p!.id).toBe('assimp-auto');
    expect(s.registry.presetForFormat('assimp', 'm.glb')!.id).toBe('source2');
  });

  it('текстура из папки модели: skin.* рядом (Quake II rerelease md5)', async () => {
    const { s } = newSession('doom3');
    const pk = makeZip({ 'models/ammo/x/md5/tris.md5mesh': MD5MESH.replace('models/test/skin', 'am_x'), 'models/ammo/x/md5/skin.dds': u8(makeDdsDxt1()), 'models/ammo/x/md5/skin_glow.dds': u8(makeDdsDxt1(8, 8)) });
    await s.addArchives([file(pk, 'pak0.pk4')]);
    await s.openEntry(s.archiveModels().items.find((i) => i.entry.path.endsWith('.md5mesh'))!);
    expect((await s.resolveTexture(0)).label).toBe('4×4');
  });
});
