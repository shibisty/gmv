// Creation Engine 1 (Bethesda): Skyrim LE / SE — NIF 20.2.0.7 (bsver 83 / 100) + BSA v104/v105 archives. NIF, KF and BSA parsing comes from @gmvjs/gamebryo.
import { bsaVersion, isNif, nifBsver } from '@gmvjs/gamebryo';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { archives: true, archiveExts: ['bsa'], archiveLabel: 'Открыть .bsa…', zUp: true, motionLabel: '+ .kf' };
const game = (id: string, title: string, hint: string, markers: string[]): GamePreset => ({ id, group: 'Игры', title, engine: 'creation1', formats: ['creation-nif'], hint, ui, status: 'stable', markers });

export const creation1Engine: EnginePlugin = defineEngine({
  id: 'creation1',
  title: 'Creation Engine 1 (Bethesda)',
  i18n: { en: EN },
  formats: [
    {
      id: 'creation-nif',
      title: 'Creation NIF (Skyrim LE/SE)',
      engine: 'creation1',
      extensions: ['nif'],
      motionExtensions: ['kf'],
      status: 'stable',
      sniff: (h) => (isNif(h) && nifBsver(h) >= 83 ? 1 : 0),
      load: async (main, ctx) => (await import('@gmvjs/gamebryo/load')).loadNif(main, ctx),
    },
  ],
  archives: [
    {
      id: 'creation-bsa',
      title: 'Bethesda BSA (v104 Skyrim LE, v105 Skyrim SE)',
      engine: 'creation1',
      extensions: ['bsa'],
      // v104 is shared with Fallout 3/NV: if @gmvjs/gamebryo is attached too, its archive opens it (same code)
      sniff: (h) => { const v = bsaVersion(h); return v === 105 ? 1 : v === 104 ? 0.5 : 0; },
      open: async (file) => (await import('@gmvjs/gamebryo/bsa')).openBsa(file),
    },
  ],
  games: [
    game('skyrim', 'The Elder Scrolls V: Skyrim (LE)', 'NIF 20.2.0.7, BSA v104. Скининг и анимации .kf (Havok .hkx не поддержан).', ['skyrim.esm']),
    game('skyrimse', 'The Elder Scrolls V: Skyrim Special Edition', 'BSTriShape, BSA v105 (LZ4). Скинованные меши SSE пока не показываются.', ['skyrim.esm', 'skyrimse.exe']),
  ],
});
