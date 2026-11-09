// Unreal Engine 3: a bridge only for now; models and animations exported to ActorX PSK/PSKX/PSA. PSK parsing comes from @gmvjs/unreal2.
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { pskFormat, pskUi } from '@gmvjs/unreal2';
import { EN } from './i18n';

export const unreal3Engine: EnginePlugin = defineEngine({
  id: 'unreal3',
  title: 'Unreal Engine 3, через экспорт PSK',
  i18n: { en: EN },
  formats: [pskFormat('unreal3')],
  games: [
    { id: 'ue3', group: 'Игры', title: 'Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…) — экспорт PSK/PSA', engine: 'unreal3', formats: ['unreal3-psk'], ui: pskUi, status: 'bridge',
      hint: 'Экспортируйте модель утилитой UModel (UEViewer) в PSK/PSKX (+ PSA для анимаций, текстуры в TGA/PNG) и выберите «Папку игры» с экспортом. Нативные .upk/.u пока не читаются.' },
  ],
});
