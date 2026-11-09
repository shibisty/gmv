// RenderWare 3 (GTA III / Vice City / San Andreas): DFF + TXD, IMG v1/v2 archives.
import { hasMagic, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
// TXD is parsed synchronously, so the module is imported statically (it is small).
import { parseTxd } from './txd';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { archives: true, archiveExts: ['img', 'dir'], archiveLabel: 'Открыть .img (+ .dir для III/VC)…', zUp: true };
const game = (id: string, title: string, hint: string, markers: string[]): GamePreset => ({ id, group: 'Игры', title, engine: 'renderware-v3', formats: ['rw-dff'], hint, ui, status: 'beta', markers });

export const renderwareV3Engine: EnginePlugin = defineEngine({
  id: 'renderware-v3',
  title: 'RenderWare 3',
  i18n: { en: EN },
  formats: [
    {
      id: 'rw-dff',
      title: 'RenderWare DFF',
      engine: 'renderware-v3',
      extensions: ['dff'],
      status: 'beta',
      // the first chunk is a Clump (0x10) or a UV animation dictionary (0x2B) before it
      sniff: (h) => (u32le(h, 0) === 0x10 ? 1 : u32le(h, 0) === 0x2b ? 0.6 : 0.2),
      load: async (main) => (await import('./dff')).convertDff(await main.arrayBuffer()),
      // a model from an archive: load the same-named .txd next to it
      async afterLoad({ main, addTextureDictionary }) {
        if (!main.archive || !main.path) return;
        const e = main.archive.lookup(main.path.replace(/\.dff$/, '.txd'));
        if (e) await addTextureDictionary(main.archive.fileOf(e));
      },
    },
  ],
  archives: [
    {
      id: 'img',
      title: 'GTA IMG (v1 .img + .dir, v2 VER2)',
      engine: 'renderware-v3',
      extensions: ['img'],
      companionExtensions: ['dir'],
      sniff: (h) => (hasMagic(h, 'VER2') ? 1 : 0.5),
      async open(file, siblings) {
        const base = file.name.toLowerCase().replace(/\.img$/, '');
        const dir = siblings.find((x) => x.name.toLowerCase() === base + '.dir') ?? null;
        return (await import('./img')).openImg(file, dir);
      },
    },
  ],
  dictionaries: [{ id: 'txd', extensions: ['txd'], parse: (buf) => parseTxd(buf) }],
  games: [
    game('gta3', 'Grand Theft Auto III', 'DFF + TXD из gta3.img. Для IMG v1 выберите .img и одноимённый .dir вместе. Анимации (IFP) — позже.', ['gta3.exe']),
    game('gtavc', 'Grand Theft Auto: Vice City', 'DFF + TXD из gta3.img (IMG v1: .img + .dir).', ['gta-vc.exe']),
    game('gtasa', 'Grand Theft Auto: San Andreas', 'DFF + TXD из gta3.img / player.img (IMG v2, один файл). Скин персонажей поддержан.', ['gta_sa.exe']),
  ],
});
