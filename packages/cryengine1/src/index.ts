// CryEngine 1 (Far Cry): "CryTek" 0x744 models (.cgf/.cga, characters with skeletons, .caf/.cal), levels (.cry + level.pak), .mtl materials.
// CryEngine 3/5 (CrCh) — @gmvjs/cryengine3.
import { decodeText, normPath, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { resolveCryMtl } from './mtl';
import { EN } from './i18n';

export { resolveCryMtl };
const MAGIC_CRYT = 0x54797243;

export const cryengine1Engine: EnginePlugin = defineEngine({
  id: 'cryengine1',
  title: 'CryEngine 1',
  i18n: { en: EN },
  formats: [
    {
      id: 'cry1-level', title: 'Far Cry: уровень (.cry редактора + level.pak)', engine: 'cryengine1', extensions: ['cry'], status: 'beta',
      sniff: (h) => (h[0] === 0x50 && h[1] === 0x4b ? 1 : 0),
      load: async (main, ctx) => (await import('./fc1level')).loadFc1Level(main, ctx),
    },
    {
      id: 'cry1-cgf', title: 'CryEngine 1 CGF/CGA (CryTek — Far Cry)', engine: 'cryengine1', extensions: ['cgf', 'cga'], status: 'beta',
      motionExtensions: ['caf'],
      sniff: (h) => (u32le(h, 0) === MAGIC_CRYT ? 1 : 0),
      async load(main) {
        const { cry1Model, parseCry1, readCaf } = await import('./cry1');
        const buf = await main.arrayBuffer(), m = cry1Model(buf, main.name), bones = m.meta?.cry1Bones as import('./cry1').Cry1Bone[] | undefined;
        m.meta = { ...m.meta, sourcePath: main.path ?? '' };
        if (bones) m.loadMotions = async (f) => [readCaf(parseCry1(await f.arrayBuffer()), bones, f.name.replace(/\.caf$/i, ''))];
        return m;
      },
      // Far Cry characters: animations from the .cal next to the model (paths relative to Objects/Characters/Animations), data on selection
      async afterLoad(ctx) {
        const arc = ctx.main.archive, path = ctx.main.path ?? '', model = ctx.model;
        if (!arc || !model.loadMotions || !model.meta?.cry1Bones) return;
        const cal = arc.lookup(path.replace(/(_lod\d+)?\.[^./]+$/i, '.cal')) ?? arc.lookup(path.replace(/\.[^./]+$/, '.cal'));
        if (!cal) return;
        const { parseCal } = await import('./cry1');
        const list = parseCal(decodeText(await arc.read(cal))), root = path.replace(/objects\/.*$/i, '') + 'objects/characters/animations/';
        const seen = new Set<string>(), motions: import('@gmvjs/core/types').NodeMotion[] = [];
        for (const { name, path: rel } of list) {
          const e = arc.lookup(normPath(root + rel)) ?? arc.lookup(normPath('objects/characters/animations/' + rel));
          if (!e || seen.has(name)) continue;
          seen.add(name);
          motions.push({ kind: 'node', name, tps: 1, chan: new Map(), duration: 0, load: async () => ({ ...(await model.loadMotions!(arc.fileOf(e)))[0]!, name }) } as import('@gmvjs/core/types').NodeMotion);
        }
        if (motions.length) ctx.addMotions(motions, cal.path.split('/').pop()!);
      },
      resolveTexture: (mesh, model, lib) => resolveCryMtl(mesh, model, lib),
    },
  ],
  games: [
    { id: 'farcry', group: 'Игры', title: 'Far Cry (CryEngine 1) — .cgf, .cga, персонажи и анимации', engine: 'cryengine1', formats: ['cry1-cgf', 'cry1-level'], status: 'beta', markers: ['FCData', 'Bin32/FarCry.exe'],
      ui: { archives: true, archiveExts: ['pak'], archiveLabel: 'Открыть .pak…', zUp: true, motionLabel: '+ .caf' },
      hint: 'Откройте «Папку игры» (FarCry) — архивы FCData/*.pak подключатся сами. Модели .cgf/.cga из Objects.pak, текстуры из Textures*.pak; у персонажей анимации из .cal рядом с моделью (сотни, читаются при выборе). Уровни — Levels/<уровень>/<уровень>.cry: ландшафт с цветом из level.pak, вода, объекты, сущности с моделями и растительность.' },
  ],
});
