// X-Ray Engine 1.x (S.T.A.L.K.E.R.): OGF v4 + OMF animations, .db/.xdb archives.
import { ascii, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const XRP_EXTS: string[] = ['xrp', 'xp', ...Array.from({ length: 20 }, (_, d) => 'xp' + d)]; // 2215 has gamedata.xp10
const DB_EXTS: string[] = ['db', 'xdb', ...'0123456789'.split('').flatMap((d) => ['db' + d, 'xdb' + d]), 'dba', 'dbb', 'dbc', 'dbd'];
const ui: GamePreset['ui'] = { motionLabel: '+ .omf', invertQuat: true, archives: true, archiveExts: [...DB_EXTS, 'exe'], archiveLabel: 'Открыть .db…' };
// early builds of Shadow of Chernobyl (X-Ray 1.0 sources, 2001 – 2007) — their own group, one preset per format era
export const BUILDS_GROUP = 'Билды S.T.A.L.K.E.R.: Тень Чернобыля';
const buildUi: GamePreset['ui'] = { motionLabel: '+ .omf', archives: true, archiveExts: XRP_EXTS, archiveLabel: 'Открыть .xrp…' };
const BUILD_FORMATS = ['xray-ogf', 'xray-level-old', 'xray-dm'];
const build = (id: string, title: string, hint: string, markers: string[], formats = BUILD_FORMATS, u = buildUi): GamePreset => ({ id, group: BUILDS_GROUP, title, engine: 'xray-v1', formats, hint, ui: u, status: 'beta', markers });
const game = (id: string, title: string, hint: string): GamePreset => ({ id, group: 'Игры', title, engine: 'xray-v1', formats: ['xray-ogf', 'xray-object', 'xray-level', 'xray-dm', 'xray-scene'], hint, ui, status: 'beta', markers: ['gamedata', 'fsgame.ltx'] });

export const xrayV1Engine: EnginePlugin = defineEngine({
  id: 'xray-v1',
  title: 'X-Ray Engine 1.x',
  i18n: { en: EN },
  formats: [
    {
      id: 'xray-ogf',
      title: 'X-Ray OGF',
      engine: 'xray-v1',
      extensions: ['ogf'],
      motionExtensions: ['omf', 'skl', 'skls'],
      status: 'beta',
      // the first chunk is OGF_HEADER (id 1), then a version byte; otherwise not certain, but not excluded either
      sniff: (h) => (u32le(h, 0) === 1 ? (u32le(h, 4) === 128 ? 0 : h[8] === 4 ? 1 : 0.6) : 0.2), // 128: a level header of the early builds
      load: async (main, ctx) => (await import('./load')).loadOgf(main, ctx),
    },
    {
      id: 'xray-object',
      title: 'X-Ray SDK .object',
      engine: 'xray-v1',
      extensions: ['object'],
      motionExtensions: ['omf', 'skl', 'skls'],
      status: 'beta',
      sniff: (h) => (u32le(h, 0) === 0x7777 ? 1 : 0),
      load: async (main, ctx) => (await import('./load')).loadObject(main, ctx),
    },
    {
      id: 'xray-level',
      title: 'X-Ray: скомпилированный уровень (level + level.geom)',
      engine: 'xray-v1',
      extensions: [],
      pathPattern: /(^|\/)levels\/[^/]+\/level$/,
      status: 'beta',
      // the first chunk is the level header (id 1, 4 bytes: version and quality)
      sniff: (h) => (u32le(h, 0) === 1 && u32le(h, 4) === 4 && u32le(h, 8) !== 16 && (u32le(h, 8) & 0xffff) >= 13 ? 0.9 : 0), // 16 is the Metro 2033 (4A) level version; below 13 — early builds
      load: async (main, ctx) => (await import('./level')).loadLevel(main, ctx),
    },
    {
      // early builds (2001 – 2003): one "level" file with its own vertex buffers; header = XRLC version + 124-byte name
      id: 'xray-level-old',
      title: 'X-Ray: уровень ранних билдов (level)',
      engine: 'xray-v1',
      extensions: [],
      pathPattern: /(^|\/)level$/i,
      status: 'beta',
      // 2001 – 2003: a 128-byte header (XRLC 4–10); 2003 – 2004: 4 bytes, u32 version 11–12 (the games: u16 version ≥ 14 + u16 quality)
      sniff: (h) => (u32le(h, 0) === 1 && ((u32le(h, 4) === 128 && [4, 5, 8, 9, 10].includes(u32le(h, 8))) || (u32le(h, 4) === 4 && [11, 12].includes(u32le(h, 8)))) ? 0.95 : 0),
      load: async (main, ctx) => (await import('./level-old')).loadOldLevel(main, ctx),
    },
    {
      id: 'xray-dm',
      title: 'X-Ray: деталь (.dm — трава, кусты)',
      engine: 'xray-v1',
      extensions: ['dm'],
      status: 'beta',
      // starts with a shader name (Latin letters, "\\", "_")
      sniff: (h) => (/^[\w\\.-]{2,}\0/.test(ascii(h, 0, Math.min(h.length, 64))) ? 0.8 : 0),
      load: async (main) => {
        const { parseDM, dmMesh } = await import('./details');
        const { boundsOf } = await import('@gmvjs/core/geometry');
        const m = parseDM(new Uint8Array(await main.arrayBuffer())), mesh = dmMesh(m, m.texture);
        return { meshes: [mesh], skeleton: null, motions: [], bounds: boundsOf([mesh]), flipZ: true, info: [`Деталь X-Ray: ${m.shader} · ${m.texture}`, `Вершин ${mesh.vertexCount}, треугольников ${m.indices.length / 3}, масштаб ${m.minScale}…${m.maxScale}`] };
      },
    },
    {
      id: 'xray-scene',
      title: 'X-Ray SDK: уровень (.level + scene_object.part)',
      engine: 'xray-v1',
      extensions: ['level'],
      status: 'beta',
      // SDK 0.7 (CoP) saves the scene as ini; binary .level files of older SDKs are not read yet
      sniff: (h) => (/^\s*\[(build_params|camera|guid|level_options|level_tag|version)\]/.test(ascii(h, 0, Math.min(h.length, 64))) ? 1 : 0),
      load: async (main, ctx) => (await import('./scene')).loadSceneLevel(main, ctx),
    },
  ],
  archives: [
    {
      // early builds: .xrp (2002 – March 2003), .xp / .xp0… (May 2003 – 2005); opened from the "Game folder" by themselves
      id: 'xray-xrp',
      title: 'X-Ray .xrp / .xp (ранние билды S.T.A.L.K.E.R.)',
      engine: 'xray-v1',
      extensions: XRP_EXTS,
      openFromFolder: true,
      sniff: (h) => (u32le(h, 0) === 0 ? 1 : 0),
      open: async (file) => (await import('./xrp')).openXrp(file),
    },
    {
      id: 'xray-db',
      title: 'X-Ray .db / .xdb (Чистое небо, Зов Припяти)',
      engine: 'xray-v1',
      extensions: DB_EXTS,
      // SoC: the game executable is an archive companion (the file table key is taken from it)
      companionExtensions: ['exe'],
      // in the "Game folder" archives open by themselves (only the file table is read): CS/CoP with a header, SoC gamedata.db*
      openFromFolder: (h, name) => u32le(h, 0) === 0x29a || (u32le(h, 0) === 0 && /^gamedata\.db[0-9a-z]$/i.test(name)),
      // CS/CoP start with the text [header] chunk (id 0x29A), SoC and mods with the data chunk (id 0)
      sniff: (h) => (u32le(h, 0) === 0x29a ? 1 : u32le(h, 0) === 0 ? 0.5 : 0),
      open: async (file, siblings) => (await import('./db')).openXrayDb(file, siblings),
    },
  ],
  exporters: [
    {
      id: 'xray-sdk',
      title: 'S.T.A.L.K.E.R.: исходники X-Ray SDK 0.7',
      target: 'xray',
      description: 'Для LevelEditor и ActorEditor (Зов Припяти, SDK 0.7): геометрия .object (большие карты режутся на ячейки), сцена .level + scene_object.part, текстуры DDS + .thm — одним ZIP. Свет, секторы, AI-сетку и сборку xrLC делаете в SDK.',
      from: ['4a', 'xray-v1'],
      fields: [
        { id: 'name', label: 'Имя уровня', type: 'text', hint: 'Латиница, цифры, «_»: rawdata/objects/gmv/<имя>, rawdata/levels/<имя>.level', default: (_m, base) => base.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'level' },
        { id: 'cell', label: 'Ячейка, м', type: 'number', min: 0, step: 8, placeholder: 'авто', hint: 'Разбиение геометрии на объекты (0 — одним объектом; для карт удобно 32–64)' },
        { id: 'scale', label: 'Масштаб', type: 'number', min: 0, step: 0.01, default: 1, hint: 'Сколько метров в одной единице модели (X-Ray: 1 единица = 1 м)' },
        { id: 'instances', label: 'Объекты уровня — ссылками', type: 'checkbox', default: true, hint: 'Каждая модель объекта одним .object в props, в сцене — ссылки с позами. Снимите, чтобы влить объекты в геометрию ячеек', when: (m) => !!m.instances },
      ],
      run: async (model, v, ctx) => {
        const { exportXraySdk } = await import('./export');
        const name = String(v.name || ctx.baseName);
        const r = await exportXraySdk(model, {
          name, cell: v.cell === '' || v.cell === undefined ? undefined : +v.cell, scale: +v.scale || 1, hidden: ctx.hidden,
          texture: (i) => ctx.texture(i), xraySource: ctx.sourceEngine === 'xray-v1', instances: v.instances !== false,
        });
        return { ...r, name: `${name}_xray_sdk` };
      },
    },
  ],
  games: [
    game('stalker-soc', 'S.T.A.L.K.E.R.: Тень Чернобыля', 'OGF v4. Анимации — внутри модели или во внешнем .omf. Архивы gamedata.db* открываются через «Папку игры» (ключ таблиц файлов берётся из bin/XR_3DA.exe вашей игры) или кнопкой «Открыть .db…» вместе с XR_3DA.exe; .xdb модов и распакованная gamedata тоже открываются. Внешние .omf из ссылок модели подключаются сами, если открыта папка gamedata или архивы; анимации торса играют вместе с ногами (выбор — «Другие части тела»). Уровни — с травой из level.details; исходники SDK: .object со скелетом и анимациями, .skl/.skls.'),
    game('stalker-cs', 'S.T.A.L.K.E.R.: Чистое небо', 'OGF v4. Откройте resources.db0–db2 (модели и текстуры) и patches/xpatch_*.db или папку gamedata. Внешние .omf из ссылок модели подключаются сами, если открыта папка gamedata или архивы; анимации торса играют вместе с ногами (выбор — «Другие части тела»). Уровни — с травой из level.details; исходники SDK: .object со скелетом и анимациями, .skl/.skls.'),
    game('stalker-cop', 'S.T.A.L.K.E.R.: Зов Припяти', 'OGF v4, в том числе 3/4-весовые вершины. Архивы .db — как у Чистого неба. Внешние .omf из ссылок модели подключаются сами, если открыта папка gamedata или архивы; анимации торса играют вместе с ногами (выбор — «Другие части тела»). Уровни — с травой из level.details; исходники SDK: .object со скелетом и анимациями, .skl/.skls.'),
    build('stalker-build-2001', '2001: демо 749, 756, 788', 'Демо 2001 года (до архива VSS): OGF версий 2 и 3, уровни XRLC 4–5 (один файл level со своими буферами вершин, текстуры TGA/BMP из maps или textures). Откройте папку билда целиком — части моделей (имя#0.ogf…) и текстуры найдутся сами. В скелетах нет bind-позы: модель собирается в первом кадре анимации покоя.', ['xr_3da.exe', 'system.ltx', 'startup.ltx']),
    build('stalker-build-2002', '2002 – начало 2003: билды 1096–1465', 'Архив data.xrp / GameData.xrp (таблица и файлы сжаты LZHUF) открывается из «Папки игры» сам или кнопкой «Открыть .xrp…»; распакованная папка data / GameData рядом важнее архива, как в игре. OGF версии 3 (статика, иерархии, скелеты из частей имя#N.ogf с анимациями внутри), уровни XRLC 5, 8 и 9 с травой из level.details (высоты — по коллизии самого уровня). В скелетах нет bind-позы: модель собирается в первом кадре анимации покоя.', ['xr_3da.exe', 'system.ltx', 'data.xrp']),
    build('stalker-build-2003', '2003 – 2004: билды 1469–1865', 'Архивы gamedata.xp0… (таблица — смещение, размер, сжатый размер; файлы сжаты LZO) открываются из «Папки игры» сами или кнопкой «Открыть .xrp…»; распакованная gamedata рядом важнее архива. OGF версии 3: скелеты с 1580 — с bind-позой из IK-данных костей и анимациями нового вида (MOTIONS2, части тела), раньше — сборка в первом кадре анимации. Уровни XRLC 9–12 (буферы вершин DX9, MU-модели с матрицами) с травой из level.details по level.cform.', ['xr_3da.exe', 'gamedata.xp0']),
    build('stalker-build-2005', '2004 – 2005: билды 1893–2307', 'Архивы gamedata.xp0… (в 2215 — до xp10) открываются из «Папки игры» сами или кнопкой «Открыть .xrp…». OGF версии 4, как в игре: bind-поза из IK-данных, внешние анимации .omf подключаются сами. Уровни XRLC 12 (один файл level, визуалы OGF v4) и 13–14 (level + level.geom, как в игре; 13 — апрельский 2205) с травой.', ['xr_3da.exe', 'gamedata.xp0'], [...BUILD_FORMATS, 'xray-level', 'xray-object']),
    build('stalker-build-2006', '2006 – 2007: билды 2559–2947', 'Архивы gamedata.db* с открытой таблицей файлов (имя, CRC, смещение, размеры; файлы сжаты LZO) открываются из «Папки игры» сами или кнопкой «Открыть .db…»; распакованная gamedata рядом важнее архива. В сборках весны 2007 (мультиплеерная stk-mp) таблица уже зашифрована, как в игре: откройте папку целиком или выберите вместе с архивами bin\\XR_3DA.exe. Форматы — как у вышедшей игры: OGF v4, внешние .omf, уровни level + level.geom с травой.', ['xr_3da.exe', 'gamedata.db0'], [...BUILD_FORMATS, 'xray-level', 'xray-object', 'xray-scene'], { motionLabel: '+ .omf', archives: true, archiveExts: DB_EXTS, archiveLabel: 'Открыть .db…' }),
  ],
});

/** Export of a model/level into X-Ray SDK sources (.object, .level, textures); the module is loaded on demand. */
export async function exportXraySdk(...args: Parameters<typeof import('./export').exportXraySdk>): ReturnType<typeof import('./export').exportXraySdk> {
  return (await import('./export')).exportXraySdk(...args);
}
export type { XrayExportOptions, XrayExportResult, TextureForExport } from './export';
export { autoLayers, XRAY_FX_PART, type XrayMotion, type XrayTrack } from './motion';
