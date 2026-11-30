// Dunia Engine 1 (Far Cry 2): .fat/.dat archives (names by hash, from the game's XML resource lists), .xbg models, .xbm materials,
// .xbt textures, .mab animations (skeleton: *_ref.skeleton in the model folder or above).
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { archives: true, archiveExts: ['fat', 'dat'], archiveLabel: 'Открыть *.fat + *.dat…' };

export const dunia1Engine: EnginePlugin = defineEngine({
  id: 'dunia1',
  title: 'Dunia Engine 1 (Far Cry 2, Avatar: The Game)',
  i18n: { en: EN },
  codecs: [{ id: 'xbt', extensions: ['xbt'], decode: async (buf) => (await import('./xbt')).decodeXbt(buf) }],
  formats: [
    {
      id: 'dunia-xbg',
      title: 'Dunia: модель .xbg (Far Cry 2, Avatar)',
      engine: 'dunia1',
      extensions: ['xbg'],
      motionExtensions: ['mab'],
      status: 'beta',
      sniff: (h) => (String.fromCharCode(...h.subarray(0, 4)) === 'HSEM' ? 1 : 0),
      load: async (main, ctx) => (await import('./xbg')).loadXbg(main, ctx),
      afterLoad: async (ctx) => {
        const arc = ctx.main.archive;
        if (!arc || !ctx.model.loadMotions) return;
        const xbg = await import('./xbg');
        const list = [...xbg.listMabMotions(ctx.model, arc), ...(await xbg.listScriptedMotions(ctx.model, arc))];
        if (list.length) ctx.addMotions(list, 'animations');
      },
    },
    {
      id: 'dunia-level',
      title: 'Dunia: уровень (Far Cry 2: worlds/<мир>/maps/*.fc2level — карта 1×1 км с объектами, <мир>.fc2level — весь мир; Avatar: worlds/<мир>/<мир>.avlevel)',
      engine: 'dunia1',
      extensions: ['fc2level', 'avlevel'],
      status: 'beta',
      sniff: (h) => (String.fromCharCode(...h.subarray(0, 12)) === 'DUNIA-LEVEL\n' ? 1 : 0),
      load: async (main, ctx) => {
        const text = new TextDecoder().decode(await main.arrayBuffer());
        return (await import('./level')).loadDuniaLevel(text, main, ctx);
      },
    },
    {
      id: 'dunia-kit',
      title: 'Avatar: персонаж в сборе (characters/<кит>/<архетип>.avchar — детали кита по тегам архетипа)',
      engine: 'dunia1',
      extensions: ['avchar'],
      motionExtensions: ['mab'],
      status: 'beta',
      sniff: (h) => (String.fromCharCode(...h.subarray(0, 10)) === 'DUNIA-KIT\n' ? 1 : 0),
      load: async (main, ctx) => {
        const text = new TextDecoder().decode(await main.arrayBuffer());
        return (await import('./kit')).loadKitCharacter(text, main, ctx);
      },
      afterLoad: async (ctx) => {
        const arc = ctx.main.archive;
        if (!arc || !ctx.model.loadMotions) return;
        const xbg = await import('./xbg');
        const list = [...xbg.listMabMotions(ctx.model, arc), ...(await xbg.listScriptedMotions(ctx.model, arc))];
        if (list.length) ctx.addMotions(list, 'animations');
      },
    },
  ],
  archives: [
    {
      id: 'avatar-pak',
      title: 'Avatar: The Game: архивы .pak',
      engine: 'dunia1',
      extensions: ['pak'],
      openFromFolder: true,
      sniff: (h) => (String.fromCharCode(...h.subarray(0, 4)) === 'PAK!' && h[4] === 4 ? 1 : 0),
      open: async (file, siblings) => (await import('./pak')).openAvatarArchive(file, siblings),
    },
    {
      id: 'dunia-fat',
      title: 'Far Cry 2: архивы .fat + .dat',
      engine: 'dunia1',
      extensions: ['fat'],
      companionExtensions: ['dat'],
      openFromFolder: true,
      sniff: (h) => (String.fromCharCode(...h.subarray(0, 4)) === '2TAF' ? 1 : 0),
      open: async (file, siblings) => (await import('./fat')).openDuniaArchive(file, siblings),
    },
  ],
  games: [
    {
      id: 'farcry2',
      group: 'Игры',
      title: 'Far Cry 2 (2008)',
      engine: 'dunia1',
      formats: ['dunia-xbg', 'dunia-kit', 'dunia-level'],
      hint: 'Откройте папку игры (или Data_Win32): архивы .fat/.dat подключатся сами, имена файлов берутся из списков ресурсов игры. Модели — graphics/…/*.xbg, персонажи и существа в сборе — characters/<кит>/<архетип>.avchar (детали кита по тегам архетипа, со скелетом и анимациями), уровни — worlds/<мир>/maps/*.fc2level (карта 1×1 км: ландшафт и объекты) и worlds/<мир>/<мир>.fc2level (весь мир — ландшафт).',
      ui,
      status: 'beta',
      markers: ['common.fat', 'worlds.fat'],
    },
    {
      id: 'avatar',
      group: 'Игры',
      title: 'James Cameron\'s Avatar: The Game (2009)',
      engine: 'dunia1',
      formats: ['dunia-xbg', 'dunia-kit', 'dunia-level'],
      hint: 'Откройте папку игры (или Data_Win32): архивы data.pak и patch.pak подключатся сами, имена файлов хранятся в самих архивах. Модели — graphics/…/*.xbg, персонажи и существа в сборе — characters/<кит>/<архетип>.avchar (детали кита по тегам архетипа, со скелетом и анимациями), уровни — worlds/<мир>/<мир>.avlevel (карта 1×1 км: ландшафт и объекты).',
      ui: { archives: true, archiveExts: ['pak'], archiveLabel: 'Открыть *.pak…' },
      status: 'beta',
      markers: ['bin/Avatar.exe', 'Data_Win32/data.pak'],
    },
  ],
});
