// Sega Rally Championship (PC, 1997 — a port of the Saturn game): models and textures straight from the CD image.
// SRALLY/*.MDL and *.TEX are data-only PE modules: Saturn SGL-style object blocks and VDP1 texture memory (track
// textures packed with byte pair encoding).
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const segaRallyEngine: EnginePlugin = defineEngine({
  id: 'segarally',
  title: 'Sega Rally Championship (PC)',
  i18n: { en: EN },
  formats: [
    {
      id: 'segarally-mdl', title: 'Sega Rally Championship: модели .mdl (трассы, машины, объекты) с текстурами .tex', engine: 'segarally', extensions: ['mdl'], status: 'beta',
      // a PE module ("MZ"): other .mdl formats (Half-Life, Quake…) start with their own magic
      sniff: (h) => (h[0] === 0x4d && h[1] === 0x5a ? 1 : 0),
      load: async (main) => (await import('./model')).loadSrMdl(main),
    },
  ],
  games: [
    { id: 'sega-rally', group: 'Игры', title: 'Sega Rally Championship (PC, 1997) — трассы и машины прямо из образа диска', engine: 'segarally', formats: ['segarally-mdl'], status: 'beta', markers: ['SRALLY/RALLY.EXE'],
      ui: { archives: true, archiveExts: ['bin', 'img', 'iso'], archiveLabel: 'Открыть образ диска (.bin / .img / .iso)…' },
      hint: 'Откройте образ диска (.bin первой дорожки из .cue — данные лежат на Track 01, остальные дорожки — музыка) через «Открыть образ…» или папку игры. Трассы — SRALLY/desert.mdl, forest.mdl, mount.mdl, lake.mdl (и *2p.mdl — версии для двух игроков): все участки на своих местах с текстурами из .tex (сжаты BPE). Машины — SRALLY/object.mdl (игровые модели, колёса, деревья-спрайты) и select.mdl (меню выбора): блоки разложены в ряд.' },
  ],
});
