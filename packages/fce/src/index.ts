// FCE (Electronic Arts, pre-EAGL): Need for Speed III / High Stakes — FCE models and BIGF containers (VIV/BIG). The engine of these games has no public name, so the package is named after the format. NFS World (Black Box, EAGL 4) is @gmvjs/eagl4.
import { hasMagic, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { FCE_MAGIC } from './magic';
import { EN } from './i18n';

export const fceEngine: EnginePlugin = defineEngine({
  id: 'fce',
  title: 'FCE (EA): Need for Speed III / High Stakes',
  i18n: { en: EN },
  formats: [
    {
      id: 'fce', title: 'NFS FCE3/FCE4', engine: 'fce', extensions: ['fce'], status: 'beta',
      sniff: (h) => (FCE_MAGIC[u32le(h, 0)] ? 1 : 0),
      load: async (main) => (await import('./fce')).convertFce(await main.arrayBuffer()),
    },
  ],
  archives: [
    {
      id: 'bigf', title: 'EA BIGF (VIV/BIG)', engine: 'fce', extensions: ['viv', 'big'],
      sniff: (h) => (hasMagic(h, 'BIGF') || hasMagic(h, 'BIG4') ? 1 : 0),
      open: async (file) => (await import('./bigf')).openBigf(file),
    },
  ],
  games: [
    { id: 'nfs34', group: 'Игры', title: 'Need for Speed III: Hot Pursuit / NFS: High Stakes — автомобили (FCE)', engine: 'fce', formats: ['fce'], status: 'beta',
      ui: { archives: true, archiveExts: ['viv', 'big'], archiveLabel: 'Открыть car.viv…' },
      hint: 'Откройте car.viv (контейнер BIGF) — внутри car.fce и car00.tga. Показывается LOD0. NFS World — отдельный пункт (@gmvjs/eagl4); NFS Underground/MW/Carbon, FIFA и Frostbite пока не читаются.' },
  ],
});
