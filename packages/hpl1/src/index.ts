// HPL Engine 1 (Penumbra): Collada models via assimp.
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { zUp: true };
const game = (id: string, title: string, hint: string): GamePreset => ({ id, group: 'Игры', title, engine: 'hpl1', formats: ['hpl1-dae'], hint, ui, status: 'beta' });

export const hpl1Engine: EnginePlugin = defineEngine({
  id: 'hpl1',
  title: 'HPL Engine 1',
  i18n: { en: EN },
  formats: [
    {
      id: 'hpl1-dae', title: 'HPL1 Collada (.dae)', engine: 'hpl1', extensions: ['dae'], status: 'beta',
      load: async (main, ctx) => (await import('@gmvjs/assimp')).loadWithAssimp(ctx.files, main),
    },
  ],
  games: [
    game('penumbra', 'Penumbra: Overture / Black Plague / Requiem (HPL1)', 'Модели Collada (.dae) через assimp. Выберите «Папку игры» — модели и текстуры найдутся сами.'),
  ],
});
