// GoldSrc (Half-Life 1, Counter-Strike 1.6): MDL v10 with skeleton and animations, textures inside the model or in an external *T.mdl;
// BSP v30 maps with WAD3 textures, lightmaps, brush entities, entity models and the sky.
import { hasMagic, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const goldsrcEngine: EnginePlugin = defineEngine({
  id: 'goldsrc',
  title: 'GoldSrc (Valve)',
  i18n: { en: EN },
  formats: [
    {
      id: 'goldsrc-mdl', title: 'GoldSrc MDL (v10)', engine: 'goldsrc', extensions: ['mdl'], status: 'beta',
      sniff: (h) => {
        if (!hasMagic(h, 'IDST') || u32le(h, 4) !== 10) return 0;
        // *T.mdl: textures only (no body parts); it is not a model, the main .mdl picks it up
        return h.length >= 208 && u32le(h, 204) === 0 && u32le(h, 180) > 0 ? 0 : 1;
      },
      load: async (main, ctx) => (await import('./mdl')).loadGoldsrcMdl(main, ctx),
    },
    {
      id: 'goldsrc-bsp', title: 'GoldSrc BSP (v30)', engine: 'goldsrc', extensions: ['bsp'], status: 'beta',
      sniff: (h) => (h.length >= 4 && u32le(h, 0) === 30 ? 1 : 0),
      load: async (main, ctx) => (await import('./bsp')).loadGoldsrcBsp(main, ctx),
    },
  ],
  games: [
    { id: 'cs16', group: 'Игры', title: 'Counter-Strike 1.6 (GoldSrc)', engine: 'goldsrc', formats: ['goldsrc-bsp', 'goldsrc-mdl'], ui: { zUp: true }, status: 'beta', markers: ['cstrike/liblist.gam'],
      hint: 'Карты cstrike/maps/*.bsp с текстурами из WAD и освещением, модели MDL с анимациями. Откройте «Папку игры…» — папку Half-Life целиком: WAD, текстуры моделей (*T.mdl) и небо лежат в cstrike и valve.' },
    { id: 'goldsrc', group: 'Игры', title: 'Half-Life 1 (GoldSrc)', engine: 'goldsrc', formats: ['goldsrc-bsp', 'goldsrc-mdl'], ui: { zUp: true }, status: 'beta', markers: ['valve/liblist.gam'],
      hint: 'Карты valve/maps/*.bsp с текстурами из WAD и освещением, модели MDL с анимациями. Текстуры во внешнем *T.mdl и анимации в *01.mdl подтянутся, если открыть «Папку игры…».' },
  ],
});
