// X-Ray Engine 2.0 (GSC Game World, the S.T.A.L.K.E.R. 2 prototype of 2011): *.model / *.skinned_model vfs snapshots,
// Lua-table materials from the sources, .tga textures, editor projects (.xprj) with terrain (.terr).
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';
import { isXr2Vfs } from './vfs';

const ui: GamePreset['ui'] = { archives: false };

export const xrayV2Engine: EnginePlugin = defineEngine({
  id: 'xray-v2',
  title: 'X-Ray Engine 2.0',
  i18n: { en: EN },
  formats: [
    {
      id: 'xray2-model',
      title: 'X-Ray 2.0: модель (*.model, *.skinned_model)',
      engine: 'xray-v2',
      extensions: ['model', 'skinned_model'],
      status: 'beta',
      // the same "little-endian" header as Survarium's .db; a Survarium model is a folder, not a file
      sniff: (h) => (isXr2Vfs(h) ? 1 : 0),
      load: async (main, ctx) => (await import('./model')).loadXr2Model(main, ctx),
    },
    {
      id: 'xray2-level',
      title: 'X-Ray 2.0: уровень — проект редактора (project.xprj + terrain/*.terr)',
      engine: 'xray-v2',
      extensions: ['xprj'],
      status: 'beta',
      sniff: (h) => (/^\s*(camera|folders|objects|map_backgrounds)\s*=/.test(String.fromCharCode(...h.subarray(0, 64))) ? 1 : 0.3),
      load: async (main, ctx) => (await import('./level')).loadXr2Level(main, ctx),
    },
  ],
  games: [
    {
      id: 'stalker2-2011',
      group: 'Игры',
      title: 'S.T.A.L.K.E.R. 2 (прототип 2011, X-Ray 2.0)',
      engine: 'xray-v2',
      formats: ['xray2-model', 'xray2-level'],
      hint: 'Откройте папку xr2-dsgn/resources (или всю xr2-dsgn) и выберите модель exported/models/…/*.model или персонажа …/*.skinned_model. Материалы берутся из sources/models, sources/material_instances и sources/materials, текстуры — .tga из sources/textures (в утёкшем архиве они только в исходниках: распакуйте sources/textures целиком или нужные папки). Скелет — exported/animations/skeletons. Уровни — проекты редактора sources/projects/…/project.xprj (модели, композиты из sources/library, террейн terrain/*.terr).',
      ui,
      status: 'beta',
      markers: ['exported', 'sources', 'stalker2-x64.cmd'],
    },
  ],
});
