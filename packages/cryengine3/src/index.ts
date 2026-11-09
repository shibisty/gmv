// CryEngine 3/5 (Crysis 2/3, Hunt, KCD…): CrCh .cgf/.cga/.skin (static) + .mtl materials (from @gmvjs/cryengine1).
// "#ivo" (Star Citizen) and the rest go through Cryengine Converter (Collada, assimp format).
import { u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { resolveCryMtl } from '@gmvjs/cryengine1';
import { EN } from './i18n';

const MAGIC_CRCH = 0x68437243, MAGIC_IVO = 0x6f766923;

export const cryengine3Engine: EnginePlugin = defineEngine({
  id: 'cryengine3',
  title: 'CryEngine 3/5',
  i18n: { en: EN },
  formats: [
    {
      id: 'cry3-cgf', title: 'CryEngine 3+ CGF/CGA/SKIN (CrCh)', engine: 'cryengine3', extensions: ['cgf', 'cga', 'skin', 'cgam', 'skinm'], status: 'beta',
      // #ivo is accepted too: the loader explains how to convert it
      sniff: (h) => { const m = u32le(h, 0); return m === MAGIC_CRCH ? 1 : m === MAGIC_IVO ? 0.7 : 0; },
      async load(main) {
        const m = (await import('./cgf')).convertCgf(await main.arrayBuffer());
        m.meta = { ...m.meta, sourcePath: main.path ?? '' };
        return m;
      },
      resolveTexture: (mesh, model, lib) => resolveCryMtl(mesh, model, lib),
    },
  ],
  games: [
    { id: 'cryengine', group: 'Игры', title: 'CryEngine 3/5 (Crysis 2/3, Hunt, KCD…) — .cgf/.cga/.skin, статика', engine: 'cryengine3', formats: ['cry3-cgf'], status: 'beta',
      ui: { archives: true, archiveExts: ['pak'], archiveLabel: 'Открыть .pak (ZIP)…', zUp: true },
      hint: 'Нативно читается только контейнер CrCh с потоковой геометрией (LOD0, без скелета и трансформов узлов); материалы .mtl → текстуры DDS. Проверено лишь на синтетике.' },
    { id: 'cryengine-dae', group: 'Игры', title: 'CryEngine (Far Cry 1, Crysis, MWO, ArcheAge, Star Citizen…) — через Cryengine Converter (Collada)', engine: 'cryengine3', formats: ['assimp'], extensions: ['dae'], ui: { zUp: true }, status: 'bridge',
      hint: 'Распакуйте .pak (это ZIP), сконвертируйте модели: cgf-converter <файл.cgf> -objectdir <папка данных> (Collada со скелетом), затем «Папка игры…» с папкой данных (Textures/…dds подхватятся).' },
  ],
});
