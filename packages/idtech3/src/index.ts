// id Tech 3: Quake III Arena (MD3), pk3 archives (ZIP, from the core).
import { hasMagic } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const arch = (ext: string): GamePreset['ui'] => ({ archives: true, archiveExts: [ext], archiveLabel: `Открыть .${ext}…`, zUp: true });

export const idtech3Engine: EnginePlugin = defineEngine({
  id: 'idtech3',
  normalY: 'gl',
  title: 'id Tech 3',
  i18n: { en: EN },
  formats: [
    {
      id: 'idtech-md3', title: 'Quake III MD3', engine: 'idtech3', extensions: ['md3'], status: 'beta',
      sniff: (h) => (hasMagic(h, 'IDP3') ? 1 : 0),
      load: async (main) => (await import('./md3')).loadMd3(await main.arrayBuffer()),
    },
  ],
  games: [
    { id: 'quake3', group: 'Игры', title: 'Quake III Arena — MD3', engine: 'idtech3', formats: ['idtech-md3'], ui: arch('pk3'), status: 'beta', markers: ['baseq3/pak0.pk3'],
      hint: 'pk3 = ZIP. Текстуры TGA/JPG по имени шейдера; .shader-скрипты пока не разбираются.' },
  ],
});
