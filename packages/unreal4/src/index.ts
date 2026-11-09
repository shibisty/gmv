// Unreal Engine 4: a bridge only for now; models and animations exported to ActorX PSK/PSKX/PSA. PSK parsing comes from @gmvjs/unreal2.
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { pskFormat, pskUi } from '@gmvjs/unreal2';
import { EN } from './i18n';

export const unreal4Engine: EnginePlugin = defineEngine({
  id: 'unreal4',
  title: 'Unreal Engine 4, через экспорт PSK',
  i18n: { en: EN },
  formats: [pskFormat('unreal4')],
  games: [
    { id: 'ue4', group: 'Игры', title: 'Unreal Engine 4 (PUBG, ARK, Borderlands 3…) — экспорт PSK/PSA (FModel/UModel)', engine: 'unreal4', formats: ['unreal4-psk'], ui: pskUi, status: 'bridge',
      hint: 'FModel/UModel: экспорт в PSK/PSKX/PSA и текстур в PNG. glTF из FModel открывайте через «Форматы (assimp) → glTF». Нативные .pak/.uasset пока не читаются.' },
  ],
});
