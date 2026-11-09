// Cast (.cast): exports from Greyhound / Wraith / Mako / Legion — Call of Duty and other games.
import { hasMagic } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const iwEngine: EnginePlugin = defineEngine({
  id: 'iw',
  title: 'IW Engine (Call of Duty), через экспорт Cast',
  i18n: { en: EN },
  formats: [
    {
      id: 'cast', title: 'Cast', engine: 'iw', extensions: ['cast'], motionExtensions: ['cast'], status: 'bridge',
      sniff: (h) => (hasMagic(h, 'cast') ? 1 : 0),
      load: async (main) => { const m = await import('./cast'); return m.convertCast(m.parseCast(await main.arrayBuffer())); },
    },
  ],
  games: [
    { id: 'cod', group: 'Игры', title: 'Call of Duty (CoD4 и новее, Black Ops, MW, Warzone…) — экспорт Cast', engine: 'iw', formats: ['cast'], status: 'bridge',
      ui: { motionAny: true, motionLabel: '+ анимация (.cast)', zUp: true },
      hint: 'Выгрузите модель утилитой Greyhound / Wraith / Mako в формате Cast (текстуры — PNG/DDS) и откройте «Папку игры…» с выгрузкой. Анимации — тоже .cast: кнопка «+ анимация» или клик в списке. SEModel/SEAnim: сконвертируйте в Cast утилитой SECast. CoD1/CoD2 (.iwd: xmodel/xmodelsurfs) пока не поддержаны.' },
  ],
});
