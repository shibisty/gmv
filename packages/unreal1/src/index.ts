// Unreal Engine 1: a bridge only for now; models and animations exported to ActorX PSK/PSKX/PSA. PSK parsing comes from @gmvjs/unreal2.
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { pskFormat, pskUi } from '@gmvjs/unreal2';
import { EN } from './i18n';

export const unreal1Engine: EnginePlugin = defineEngine({
  id: 'unreal1',
  title: 'Unreal Engine 1, через экспорт PSK',
  i18n: { en: EN },
  formats: [pskFormat('unreal1')],
  games: [
    { id: 'ue1', group: 'Игры', title: 'Unreal Engine 1 (Unreal, Unreal Tournament, Deus Ex…) — экспорт PSK/PSA', engine: 'unreal1', formats: ['unreal1-psk'], ui: pskUi, status: 'bridge',
      hint: 'Экспортируйте модель утилитой UModel (UEViewer) в PSK/PSKX (+ PSA для анимаций, текстуры в TGA/PNG) и выберите «Папку игры» с экспортом. Unreal Gold и UT99 читаются нативно — отдельные пункты (пакет @gmvjs/unreal2); для других игр на UE1 (Deus Ex, Rune…) — экспорт.' },
  ],
});
