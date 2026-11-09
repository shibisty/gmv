// HPL Engine 2 (Amnesia): Collada models via assimp + .mat materials.
import { baseName } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { matDiffuse } from './mat';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { zUp: true };
const game = (id: string, title: string, hint: string): GamePreset => ({ id, group: 'Игры', title, engine: 'hpl2', formats: ['hpl2-dae'], hint, ui, status: 'beta' });

export const hpl2Engine: EnginePlugin = defineEngine({
  id: 'hpl2',
  title: 'HPL Engine 2',
  i18n: { en: EN },
  formats: [
    {
      id: 'hpl2-dae', title: 'HPL2 Collada (.dae) + .mat', engine: 'hpl2', extensions: ['dae'], status: 'beta',
      load: async (main, ctx) => (await import('@gmvjs/assimp')).loadWithAssimp(ctx.files, main),
    },
  ],
  materials: [
    {
      // HPL2 .mat next to the model (looked up by material name in the "Game folder")
      id: 'hpl-mat',
      async resolve(mesh, lib) {
        if (!mesh.material) return null;
        const base = baseName(mesh.material).toLowerCase().replace(/\.[^.]+$/, '');
        const hit = lib.findByBase(base + '.mat');
        if (!hit) return null;
        const tex = matDiffuse(await lib.readText(hit));
        return tex ? lib.find(tex) : null;
      },
    },
  ],
  games: [
    game('amnesia', 'Amnesia: The Dark Descent (HPL2)', 'Модели .dae (Collada) + материалы .mat. Скелеты и анимации — внутри .dae. Бинарный .msh пока не поддержан.'),
    game('amfp', 'Amnesia: A Machine for Pigs (HPL2)', 'Как для TDD: .dae + .mat.'),
  ],
});
