// id Tech 2: Quake (MDL), Quake II (MD2), PAK archives.
import { hasMagic } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const arch = (ext: string): GamePreset['ui'] => ({ archives: true, archiveExts: [ext], archiveLabel: `Открыть .${ext}…`, zUp: true });

export const idtech2Engine: EnginePlugin = defineEngine({
  id: 'idtech2',
  normalY: 'gl',
  title: 'id Tech 2',
  i18n: { en: EN },
  formats: [
    {
      id: 'idtech-mdl', title: 'Quake MDL', engine: 'idtech2', extensions: ['mdl'], status: 'beta',
      sniff: (h) => (hasMagic(h, 'IDPO') ? 1 : 0),
      async load(main, ctx) {
        const { loadMdl } = await import('./models');
        return loadMdl(await main.arrayBuffer(), await ctx.readPath('gfx/palette.lmp'));
      },
    },
    {
      id: 'idtech-md2', title: 'Quake II MD2', engine: 'idtech2', extensions: ['md2'], status: 'beta',
      sniff: (h) => (hasMagic(h, 'IDP2') ? 1 : 0),
      load: async (main) => (await import('./models')).loadMd2(await main.arrayBuffer()),
    },
  ],
  archives: [
    {
      id: 'pak', title: 'Quake PAK', engine: 'idtech2', extensions: ['pak'],
      sniff: (h) => (hasMagic(h, 'PACK') ? 1 : 0),
      open: async (file) => (await import('./pak')).openPak(file),
    },
  ],
  games: [
    { id: 'quake', group: 'Игры', title: 'Quake (id Tech 2) — MDL', engine: 'idtech2', formats: ['idtech-mdl'], ui: arch('pak'), status: 'beta', markers: ['id1/pak0.pak'],
      hint: 'Откройте pak0.pak: палитра (gfx/palette.lmp) берётся оттуда. Скин встроен в MDL.' },
    { id: 'quake2', group: 'Игры', title: 'Quake II — MD2', engine: 'idtech2', formats: ['idtech-md2'], ui: arch('pak'), status: 'beta', markers: ['baseq2/pak0.pak'],
      hint: 'Модели из pak0.pak, скины PCX ищутся в архиве. Анимации — по группам кадров.' },
  ],
});
