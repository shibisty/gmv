// id Tech 2: Quake (MDL, BSP 29 / BSP2 maps), Quake II (MD2, IBSP 38 / QBSP maps), PAK archives.
import { hasMagic, u32le } from '@gmvjs/core/binary';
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
      id: 'kex-md5', title: 'Quake / Quake II rerelease MD5', engine: 'idtech2', extensions: ['md5mesh'], status: 'beta',
      // the KEX exporter's header; 2 > the Doom 3 MD5 format's 1, so rerelease models come here
      sniff: (h) => (/MD5Version\s+10\s*\/\/\s*Parameters used during export/.test(String.fromCharCode(...h.subarray(0, 200))) && /commandline\s+""/.test(String.fromCharCode(...h.subarray(0, 256))) ? 2 : 0),
      load: async (main, ctx) => (await import('./kexmd5')).loadKexMd5(main, ctx),
    },
    {
      id: 'quake-sprite', title: 'Quake / Quake II sprite', engine: 'idtech2', extensions: ['spr', 'sp2'], status: 'beta',
      // Quake IDSP v1 and Quake II IDS2; GoldSrc IDSP v2 sprites are not this format
      sniff: (h) => (hasMagic(h, 'IDSP') && h[4] === 1 && !h[5] ? 1 : hasMagic(h, 'IDS2') ? 1 : 0),
      load: async (main, ctx) => (await import('./sprite')).loadSprite(main, ctx),
    },
    {
      id: 'idtech-mdl', title: 'Quake MDL', engine: 'idtech2', extensions: ['mdl'], status: 'beta',
      sniff: (h) => (hasMagic(h, 'IDPO') ? 1 : 0),
      async load(main, ctx) {
        const { loadMdl } = await import('./models');
        return loadMdl(await main.arrayBuffer(), await ctx.readPath('gfx/palette.lmp'));
      },
    },
    {
      id: 'quake-bsp', title: 'Quake BSP (v29, BSP2)', engine: 'idtech2', extensions: ['bsp'], status: 'beta',
      sniff: (h) => (h.length >= 4 && (u32le(h, 0) === 29 || hasMagic(h, 'BSP2') || hasMagic(h, '2PSB')) ? 1 : 0),
      load: async (main, ctx) => (await import('./q1bsp')).loadQ1Bsp(main, ctx),
    },
    {
      id: 'quake2-bsp', title: 'Quake II BSP (IBSP 38, QBSP)', engine: 'idtech2', extensions: ['bsp'], status: 'beta',
      sniff: (h) => ((hasMagic(h, 'IBSP') || hasMagic(h, 'QBSP')) && h.length >= 8 && u32le(h, 4) === 38 ? 1 : 0),
      load: async (main, ctx) => (await import('./q2bsp')).loadQ2Bsp(main, ctx),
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
      // the "Game folder" (id1, baseq2, mods) opens its pak*.pak right away
      openFromFolder: (h) => hasMagic(h, 'PACK'),
      open: async (file) => (await import('./pak')).openPak(file),
    },
  ],
  games: [
    { id: 'quake', group: 'Игры', title: 'Quake (id Tech 2) — карты BSP, модели MDL', engine: 'idtech2', formats: ['quake-bsp', 'idtech-mdl', 'kex-md5', 'quake-sprite'], ui: arch('pak'), status: 'beta', markers: ['id1/pak0.pak'],
      hint: 'Выберите «Папку игры» — id1 (или rerelease/id1, мод): pak-архивы откроются сами. Карты maps/*.bsp с освещением (цветным из .lit), монстрами и предметами; палитра gfx/palette.lmp берётся из pak0.pak.' },
    { id: 'quake2', group: 'Игры', title: 'Quake II — карты BSP, модели MD2', engine: 'idtech2', formats: ['quake2-bsp', 'idtech-md2', 'kex-md5', 'quake-sprite'], ui: arch('pak'), status: 'beta', markers: ['baseq2/pak0.pak'],
      hint: 'Выберите «Папку игры» — baseq2 (или rerelease/baseq2): pak-архивы откроются сами. Карты maps/*.bsp с текстурами .wal (палитра pics/colormap.pcx), освещением и моделями MD2 монстров и предметов.' },
  ],
});
