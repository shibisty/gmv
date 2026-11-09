// 4A Engine (Metro 2033): content.vfi + *.vfs archives, levels (geometry + level.bin objects), models, textures.
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { archives: true, archiveExts: ['vfi', 'vfs0', 'vfs1'], archiveLabel: 'Открыть content.vfi + .vfs…' };

export const fourAEngine: EnginePlugin = defineEngine({
  id: '4a',
  title: '4A Engine',
  i18n: { en: EN },
  formats: [
    {
      id: '4a-level',
      title: '4A: уровень (maps/<уровень>/level + level.geom_pc)',
      engine: '4a',
      extensions: [],
      pathPattern: /(^|\/)maps\/[^/]+\/level$/,
      status: 'beta',
      // chunk 1 (4 bytes): version 16 in Metro 2033 (X-Ray has u16 14 + u16 quality there)
      sniff: (h) => (h[0] === 1 && h[4] === 4 && h[8] === 16 && h[9] === 0 && h[10] === 0 ? 1 : 0),
      load: async (main, ctx) => (await import('./level')).loadMetroLevel(main, ctx),
      resolveTexture: async (mesh, _model, lib) => (await import('./level')).resolveMetroTexture(mesh.texture, lib),
      resolveMaps: async (mesh, _model, lib) => (await import('./level')).resolveMetroMaps(mesh.texture, lib),
    },
    {
      id: '4a-model',
      title: '4A: модель (.model, .mesh + .skeleton)',
      engine: '4a',
      extensions: ['model', 'mesh'],
      motionExtensions: ['motion'],
      status: 'beta',
      // first chunk: 0x01 header (64 bytes) or 0x09 meshes
      sniff: (h) => ((h[0] === 1 && h[4] === 64 && h[1] === 0 && h[5] === 0) || (h[0] === 9 && h[1] === 0 && h[2] === 0 && h[3] === 0) ? 1 : 0),
      load: async (main, ctx) => (await import('./model')).loadMetroModel(main, ctx),
      // skeleton animations from the same archive (motions/<folder from .skeleton>): the list now, data on selection
      afterLoad: async (ctx) => {
        const arc = ctx.main.archive, path = ctx.main.path ?? '';
        if (!arc || !ctx.model.loadMotions) return;
        const { listMetroMotions, meshesRoot } = await import('./model'), root = meshesRoot(path).replace(/meshes\/$/, '');
        const list = listMetroMotions(ctx.model, arc, root);
        if (list.length) ctx.addMotions(list, 'motions');
      },
      resolveTexture: async (mesh, _model, lib) => (await import('./level')).resolveMetroTexture(mesh.texture, lib),
      resolveMaps: async (mesh, _model, lib) => (await import('./level')).resolveMetroMaps(mesh.texture, lib),
    },
  ],
  archives: [
    {
      id: '4a-vfi',
      title: '4A: индекс .vfi + данные .vfs (Metro 2033)',
      engine: '4a',
      extensions: ['vfi'],
      companionExtensions: ['vfs0', 'vfs1', 'vfs2'],
      // first chunk: header with id −1 and length 20
      sniff: (h) => (h[0] === 0xff && h[1] === 0xff && h[2] === 0xff && h[3] === 0xff && h[4] === 20 ? 1 : 0),
      open: async (file, siblings) => (await import('./vfs')).openVfi(file, siblings),
    },
  ],
  games: [
    { id: 'metro2033', group: 'Игры', title: 'Metro 2033 (2010)', engine: '4a', formats: ['4a-level', '4a-model'], hint: 'Выберите content.vfi вместе с content.vfs0 и textures.vfs0/1 (или папку игры) и откройте maps/<уровень>/level (геометрия и объекты уровня) или meshes/…/*.model.', ui, status: 'beta', markers: ['metro2033.exe', 'content.vfi'] },
  ],
});
