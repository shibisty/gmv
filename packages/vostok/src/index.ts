// Vostok Engine (Survarium): resources.NN.db archives (with updates), *.model / *.skinned_model model folders, .material materials.
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { archives: true, archiveExts: ['db'], archiveLabel: 'Открыть resources.*.db…' };

export const vostokEngine: EnginePlugin = defineEngine({
  id: 'vostok',
  title: 'Vostok Engine (Survarium)',
  i18n: { en: EN },
  formats: [
    {
      id: 'vostok-model',
      title: 'Survarium: модель (папка *.model / *.skinned_model), комплект персонажа (*.outfit), уровень (*.vlevel)',
      engine: 'vostok',
      extensions: ['model', 'skinned_model', 'outfit', 'vlevel'],
      status: 'beta',
      sniff: (h) => (String.fromCharCode(...h.subarray(0, 7)) === 'VOSTOK-' ? 1 : 0),
      load: async (main, ctx) => (await import('./model')).loadVostokModel(main, ctx),
      afterLoad: async (ctx) => {
        const arc = ctx.main.archive;
        if (!arc || !ctx.model.loadMotions) return;
        const list = (await import('./model')).listVostokMotions(ctx.model, arc);
        if (list.length) ctx.addMotions(list, 'animations');
      },
    },
  ],
  archives: [
    {
      id: 'vostok-db',
      title: 'Survarium: архивы resources.NN.db',
      engine: 'vostok',
      extensions: ['db'],
      openFromFolder: true,
      sniff: (h) => (String.fromCharCode(...h.subarray(0, 13)) === 'little-endian' ? 1 : 0),
      open: async (file, siblings) => (await import('./db')).openVostokDb(file, siblings),
    },
  ],
  games: [
    {
      id: 'survarium',
      group: 'Игры',
      title: 'Survarium (2015)',
      engine: 'vostok',
      formats: ['vostok-model'],
      hint: 'Откройте папку game (или выберите все resources.*.db — обновления подключатся поверх) и выберите папку модели models/…/*.model или *.skinned_model, комплект персонажа models/character/…/*.outfit (части + голова) или уровень projects/<уровень>/<режим>.vlevel.',
      ui,
      status: 'beta',
      markers: ['resources.00.db'],
    },
  ],
});
