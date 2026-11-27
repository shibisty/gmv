// AtmosFear (Action Forms): Cryostasis: Sleep of Reason, Vivisector. CMF models (quads, per-face UVs, skeleton with two
// bones per vertex), CHA animations, CSF level sectors with placed entities; materials from the game's shader scripts.
import { u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const atmosfearEngine: EnginePlugin = defineEngine({
  id: 'atmosfear',
  title: 'AtmosFear (Action Forms)',
  i18n: { en: EN },
  formats: [
    {
      id: 'atmosfear-cmf', title: 'AtmosFear CMF', engine: 'atmosfear', extensions: ['cmf'], status: 'beta', motionExtensions: ['cha'],
      sniff: (h) => (h.length >= 4 && u32le(h, 0) === 0x43464255 ? 1 : 0),
      load: async (main, ctx) => (await import('./model')).loadCmf(main, ctx),
    },
    {
      id: 'atmosfear-csf', title: 'AtmosFear CSF', engine: 'atmosfear', extensions: ['csf'], status: 'beta',
      sniff: (h) => (h.length >= 4 && u32le(h, 0) === 0x43464255 ? 1 : 0),
      load: async (main, ctx) => (await import('./model')).loadCsf(main, ctx),
    },
  ],
  games: [
    { id: 'cryostasis', group: 'Игры', title: 'Анабиоз: Сон разума / Cryostasis (AtmosFear)', engine: 'atmosfear', formats: ['atmosfear-cmf', 'atmosfear-csf'], status: 'beta', markers: ['data/scripts/description/characters.cfg', 'cryostasis.exe'],
      hint: 'Откройте «Папку игры…» — папку игры или её Data: материалы берутся из Data/Scripts/description/Materials, текстуры из Data/Textures. Модели Data/Models/**/*.cmf (персонажи со скелетом, анимации из Data/Tracks подхватываются), уровни — Data/Areas/<уровень>/Sectors/level.csf (все секторы папки и объекты из entities.cfg).' },
  ],
});
