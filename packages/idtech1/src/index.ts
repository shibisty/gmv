// id Tech 1 (id Software, 1993): Doom, Doom II, Final Doom (TNT: Evilution, The Plutonia Experiment), the 2024
// rerelease (No Rest for the Living, the Master Levels, SIGIL, Legacy of Rust) and the Doom 64 remaster (2020). WADs open as archives of levels; a level
// is built in 3D with its walls, BSP-cut floors and ceilings, sector light and thing sprites, with the textures, flats,
// sprites and palette of its WAD, its resource WADs and the IWAD (wad.ts wadChain).
import { defineEngine, type EnginePlugin, type LoadContext } from '@gmvjs/core/plugin';
import type { Model, VFile } from '@gmvjs/core/types';
import { EN } from './i18n';

const isWad = (h: Uint8Array) => (h[1] === 0x57 && h[2] === 0x41 && h[3] === 0x44 && (h[0] === 0x49 || h[0] === 0x50) ? 1 : 0);

async function loadMap(main: VFile, ctx: LoadContext): Promise<Model> {
  const [{ unpackMap, wadInfo, wadChain }, { parseMap }, { Resources }, { buildLevel }] = await Promise.all([import('./wad'), import('./data'), import('./res'), import('./level')]);
  const { name, lumps } = unpackMap(new Uint8Array(await main.arrayBuffer()));
  const all = ctx.archives.map(wadInfo).filter((w) => !!w);
  const own = wadInfo(main.archive) ?? all.find((w) => w.maps.includes(name)) ?? null;
  const chain = own ? wadChain(own, all, name) : all;
  if (!chain.length) throw new Error(`${main.name}: нет WAD с текстурами — откройте уровень из WAD (вместе с IWAD игры)`);
  const res = new Resources(chain);
  await res.init();
  const label = own ? own.name.toUpperCase() : 'Doom';
  const textures = chain.find((w) => w.textureNames.length)?.textureNames ?? [];
  return buildLevel(await parseMap(name, lumps, textures), res, label);
}

export const idtech1Engine: EnginePlugin = defineEngine({
  id: 'idtech1',
  title: 'id Tech 1 (Doom)',
  i18n: { en: EN },
  formats: [
    {
      id: 'doom-map', title: 'Doom: уровень (из WAD)', engine: 'idtech1', extensions: ['doommap'], status: 'beta',
      sniff: (h) => (h[0] === 0x44 && h[1] === 0x4d && h[2] === 0x41 && h[3] === 0x50 ? 1 : 0),
      load: loadMap,
    },
  ],
  archives: [
    {
      id: 'doom-wad', title: 'Doom WAD (IWAD / PWAD)', engine: 'idtech1', extensions: ['wad'],
      sniff: (h) => isWad(h),
      openFromFolder: (h) => isWad(h) > 0,
      open: async (file) => (await import('./wad')).openWad(file),
    },
  ],
  games: [
    { id: 'doom', group: 'Игры', title: 'Doom / The Ultimate Doom — уровни в 3D (WAD)', engine: 'idtech1', formats: ['doom-map'], status: 'beta',
      markers: ['base/DOOM.WAD', 'DOOM.WAD', 'rerelease/doom.wad', 'doom.wad'],
      ui: { archives: true, archiveExts: ['wad'], archiveLabel: 'Открыть WAD…' },
      hint: 'Выберите «Папку игры» (Ultimate Doom) — WAD откроются сами: уровни maps/e1m1.doommap… со стенами, полами, потолками (скрыты), светом секторов, предметами и монстрами. PWAD (SIGIL) берёт недостающие текстуры из IWAD рядом — откройте их вместе.' },
    { id: 'doom2', group: 'Игры', title: 'Doom II / Final Doom — уровни в 3D (WAD)', engine: 'idtech1', formats: ['doom-map'], status: 'beta',
      markers: ['base/DOOM2.WAD', 'DOOM2.WAD', 'rerelease/doom2.wad', 'doom2.wad', 'TNT.WAD', 'PLUTONIA.WAD'],
      ui: { archives: true, archiveExts: ['wad'], archiveLabel: 'Открыть WAD…' },
      hint: 'Выберите «Папку игры» (Doom 2 или rerelease) — WAD откроются сами: уровни maps/map01.doommap… PWAD (nerve.wad, masterlevels.wad, id1.wad «Legacy of Rust») берут текстуры у своих ресурсных WAD (id1-res, id1-tex) и у doom2.wad.' },
    { id: 'doom64', group: 'Игры', title: 'Doom 64 (ремастер 2020) — уровни в 3D (DOOM64.WAD)', engine: 'idtech1', formats: ['doom-map'], status: 'beta',
      markers: ['DOOM64.WAD'],
      ui: { archives: true, archiveExts: ['wad'], archiveLabel: 'Открыть DOOM64.WAD…' },
      hint: 'Выберите «Папку игры» Doom 64 или откройте DOOM64.WAD — уровни maps/map01.doommap… с цветным светом секторов, текстурами и спрайтами ремастера (PNG), предметами и монстрами всех уровней сложности. Потолки скрыты по умолчанию.' },
  ],
});
