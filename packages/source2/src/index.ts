// Source 2 (Dota 2, CS2, Half-Life: Alyx): a bridge only for now; models exported to glTF/GLB are read by the assimp format (@gmvjs/assimp).
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const source2Engine: EnginePlugin = defineEngine({
  id: 'source2',
  title: 'Source 2 (Valve), через экспорт glTF',
  i18n: { en: EN },
  games: [
    { id: 'source2', group: 'Игры', title: 'Source 2: Dota 2, CS2, Half-Life: Alyx — через экспорт glTF', engine: 'source2', formats: ['assimp'], extensions: ['glb', 'gltf'], ui: { zUp: true }, status: 'bridge',
      hint: 'Нативные vmdl_c/vtex_c пока не читаются. Экспортируйте модели в glTF/GLB в Source 2 Viewer (ValveResourceFormat) и откройте здесь.' },
  ],
});
