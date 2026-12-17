// 4A Engine (Metro 2033, Last Light, 2033 Redux, Last Light Redux): content.vfi / content.vfx + *.vfs archives, levels (geometry +
// level.bin objects), models, textures (raw DXT pieces; Crunch .512c/.1024c in Last Light).
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { archives: true, archiveExts: ['vfi', 'vfs0', 'vfs1'], archiveLabel: 'Открыть content.vfi + .vfs…' };
const uiVfx: GamePreset['ui'] = { archives: true, archiveExts: ['vfx', 'vfx0', 'vfs0', 'vfs1', 'vfs2'], archiveLabel: 'Открыть content.vfx + .vfs…' };
const VFX_HINT = 'Откройте папку игры (или content.vfx вместе со всеми .vfs) и выберите maps/{maps}<уровень>/level (геометрия и объекты уровня) или meshes/…/*.model.';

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
      pathPattern: /(^|\/)maps\/(?:20\d\d\/|benchmarks\/)?[^/]+\/level$/,
      status: 'beta',
      // chunk 1 (4 bytes): version 16 in Metro 2033 (X-Ray has u16 14 + u16 quality there)
      sniff: (h) => (h[0] === 1 && h[4] === 4 && h[8] === 16 && h[9] === 0 && h[10] === 0 ? 1 : 0),
      load: async (main, ctx) => (await import('./level')).loadMetroLevel(main, ctx),
      resolveTexture: async (mesh, _model, lib) => (await import('./level')).resolveMetroTexture(mesh.texture, lib),
      resolveMaps: async (mesh, _model, lib) => (await import('./level')).resolveMetroMaps(mesh.texture, lib),
    },
    {
      id: '4a-model',
      title: '4A: модель (.model, .mesh + .skeleton; Last Light / Redux — встроенный скелет или .skeleton.bin, анимации .m2)',
      engine: '4a',
      extensions: ['model', 'mesh'],
      motionExtensions: ['motion', 'm2'],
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
      title: '4A: индекс .vfi + данные .vfs (Metro 2033; патчи content.upk* поверх)',
      engine: '4a',
      extensions: ['vfi'],
      companionExtensions: ['vfs0', 'vfs1', 'vfs2', 'upk0', 'upk1', 'upk2', 'upk3', 'upk4', 'upk5'],
      // first chunk: header with id −1 and length 20
      sniff: (h) => (h[0] === 0xff && h[1] === 0xff && h[2] === 0xff && h[3] === 0xff && h[4] === 20 ? 1 : 0),
      open: async (file, siblings) => (await import('./vfs')).openVfi(file, siblings),
    },
    {
      id: '4a-vfx',
      title: '4A: индекс .vfx + данные .vfs (Last Light, Redux)',
      engine: '4a',
      extensions: ['vfx'],
      // patch.vfx0 (Last Light) and the data packages are taken with content.vfx
      companionExtensions: ['vfx0', 'vfs0', 'vfs1', 'vfs2'],
      openFromFolder: true,
      // u32 version 1, u32 compression 1
      sniff: (h) => (h[0] === 1 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 1 && h[5] === 0 && h[6] === 0 && h[7] === 0 ? 1 : 0),
      open: async (file, siblings) => (await import('./vfs')).openVfx(file, siblings),
    },
  ],
  games: [
    { id: 'metro2033', group: 'Игры', title: 'Metro 2033 (2010)', engine: '4a', formats: ['4a-level', '4a-model'], hint: 'Выберите content.vfi вместе с content.vfs0 и textures.vfs0/1 (или папку игры) и откройте maps/<уровень>/level (геометрия и объекты уровня) или meshes/…/*.model.', ui, status: 'beta', markers: ['metro2033.exe', 'content.vfi'] },
    { id: 'metro-last-light', group: 'Игры', title: 'Metro: Last Light (2013)', engine: '4a', formats: ['4a-level', '4a-model'], hint: VFX_HINT.replace('{maps}', '') + ' Патч patch.vfx0 подключается сам.', ui: uiVfx, status: 'beta', markers: ['MetroLL.exe', 'content.vfx', 'patch.vfx0'] },
    { id: 'metro2033-redux', group: 'Игры', title: 'Metro 2033 Redux (2014)', engine: '4a', formats: ['4a-level', '4a-model'], hint: VFX_HINT.replace('{maps}', '2033/'), ui: uiVfx, status: 'beta', markers: ['metro.exe', 'content.vfx', 'content00.vfs0'] },
    { id: 'metro-last-light-redux', group: 'Игры', title: 'Metro: Last Light Redux (2014)', engine: '4a', formats: ['4a-level', '4a-model'], hint: VFX_HINT.replace('{maps}', '2034/'), ui: uiVfx, status: 'beta', markers: ['metro.exe', 'content.vfx', 'content00.vfs0'] },
  ],
});
