// Unreal Engine 3: natively Unreal Tournament 3 packages (version 512: textures, StaticMesh, SkeletalMesh, maps; LZO-compressed packages);
// other UE3 games through ActorX PSK/PSKX/PSA export (PSK parsing comes from @gmvjs/unreal2).
import { u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { pskFormat, pskUi } from '@gmvjs/unreal2';
import { EN } from './i18n';

/** UE3 package head: little-endian (PC) or big-endian (Xbox 360, PS3) magic, version 300+; or a package compressed as a whole. */
function isUe3Head(h: Uint8Array): boolean {
  if (h.length < 8) return false;
  if (u32le(h, 0) === 0x9e2a83c1) return (h[4]! | (h[5]! << 8)) >= 300;
  if (u32le(h, 0) !== 0xc1832a9e) return false;
  const v = ((h[4]! << 24) | (h[5]! << 16) | (h[6]! << 8) | h[7]!) >>> 0;
  return (v & 0xffff) >= 300 || v === 0x20000;
}

export const unreal3Engine: EnginePlugin = defineEngine({
  id: 'unreal3',
  title: 'Unreal Engine 3',
  i18n: { en: EN },
  archives: [
    {
      id: 'ue3', title: 'Пакеты Unreal Engine 3 (.upk, .u; сжатые LZO/zlib; Xbox 360 .xxx — big-endian, LZX)', engine: 'unreal3', extensions: ['upk', 'u', 'xxx'],
      sniff: (h) => (isUe3Head(h) ? 1 : 0),
      // in the "Game folder" packages open by themselves: only the summary and tables are read, objects on selection
      openFromFolder: (h) => isUe3Head(h),
      // texture file caches (Xbox 360: Textures.tfc, CharTextures.tfc…) come along with the packages
      companionExtensions: ['tfc'],
      open: async (file, siblings) => (await import('./ue3archive')).openUe3Package(file, siblings),
    },
    {
      // UTGame/Config/DefaultCustomChar.ini: the characters assembled from parts (head, torso, arms…)
      id: 'ue3-chars', title: 'Персонажи Unreal Tournament 3 (DefaultCustomChar.ini)', engine: 'unreal3', extensions: ['ini'],
      sniff: (_h, name) => (/(^|[\\/])DefaultCustomChar\.ini$/i.test(name) ? 1 : 0),
      openFromFolder: (_h, name) => /(^|[\\/])DefaultCustomChar\.ini$/i.test(name),
      open: async (file) => (await import('./ue3char')).openCharList(file),
    },
  ],
  codecs: [{ id: 'ue3-texture', extensions: ['ue3tex'], decode: async (buf) => (await import('./ue3archive')).unpackRgba3(buf) }],
  formats: [
    {
      id: 'ue3-staticmesh', title: 'Unreal Engine 3: StaticMesh (из пакета .upk)', engine: 'unreal3', extensions: ['ue3sm'], status: 'beta',
      load: async (main) => (await import('./ue3mesh')).loadStaticMesh3(main),
    },
    {
      id: 'ue3-skeletalmesh', title: 'Unreal Engine 3: SkeletalMesh с анимациями AnimSet (из пакета .upk)', engine: 'unreal3', extensions: ['ue3skm'], status: 'beta',
      load: async (main) => (await import('./ue3skel')).loadSkeletalMesh3(main),
    },
    {
      id: 'ue3-map', title: 'Unreal Engine 3: карта (.ut3 — BSP, ландшафт, StaticMesh)', engine: 'unreal3', extensions: ['ut3'], status: 'beta',
      sniff: (h) => (u32le(h, 0) === 0x9e2a83c1 && (h[4]! | (h[5]! << 8)) >= 300 ? 1 : 0),
      load: async (main) => (await import('./ue3map')).loadUe3Map(main),
    },
    {
      id: 'ue3-level', title: 'Unreal Engine 3: уровень из пакета (StaticMesh, коллекции, BSP, ландшафт; с подуровнями)', engine: 'unreal3', extensions: ['ue3lvl'], status: 'beta',
      load: async (main) => (await import('./ue3map')).loadUe3Level(main),
    },
    {
      id: 'ue3-character', title: 'Unreal Tournament 3: персонаж из частей (DefaultCustomChar.ini)', engine: 'unreal3', extensions: ['ue3char'], status: 'beta',
      load: async (main, ctx) => (await import('./ue3char')).loadCharacter3(main, ctx),
    },
    pskFormat('unreal3'),
  ],
  games: [
    { id: 'ut3', group: 'Игры', title: 'Unreal Tournament 3 — персонажи, оружие, статика, карты', engine: 'unreal3', formats: ['ue3-character', 'ue3-skeletalmesh', 'ue3-staticmesh', 'ue3-map'], status: 'beta', markers: ['Binaries/UT3.exe', 'UTGame/CookedPC'],
      ui: { archives: true, archiveExts: ['upk', 'u'], archiveLabel: 'Открыть пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Unreal Tournament 3 или UTGame/CookedPC): пакеты .upk подключатся сами, сжатые LZO тоже. Готовые персонажи (Персонажи/<фракция>/<имя>) собираются из частей — голова, торс, наплечники, руки, бёдра, ботинки, шлем — по UTGame/Config/DefaultCustomChar.ini (нужна папка игры целиком); в руку можно дать оружие (сокет WeaponPoint), можно выбрать красную или синюю командную раскраску. Отдельные части и оружие — SkeletalMesh из Characters/*.upk и Weapons/*.upk с анимациями AnimSet (подбираются по именам костей из всех открытых пакетов: CH_AnimHuman, CH_AnimKrall…). Статика — StaticMesh из Environments/*.upk и других пакетов с материалами и текстурами (MaterialInstanceConstant → текстура диффуза). Большие мипы персонажей лежат в основном пакете (CH_…_Male.upk), а в пакетах _SF — только малые: откройте папку целиком. Карты CookedPC/Maps/*.ut3 — BSP уровня, ландшафт со слоями, все StaticMesh и SkeletalMesh в позе привязки (узлы и ядра Onslaught, базы флагов); меши, которые актёр берёт из архетипа, тоже ставятся (меши, материалы и текстуры лежат в самой карте). Световые лучи и другие полупрозрачные поверхности по умолчанию скрыты; деревья SpeedTree не показываются.' },
    { id: 'silent-hill-downpour', group: 'Игры', title: 'Silent Hill: Downpour (Xbox 360) — персонажи, монстры, оружие, уровни прямо из образа', engine: 'unreal3', formats: ['ue3-skeletalmesh', 'ue3-staticmesh', 'ue3-level'], status: 'beta', markers: ['SHGame/CookedXenon'],
      ui: { archives: true, archiveExts: ['iso', 'xxx'], archiveLabel: 'Открыть образ .iso или пакеты .xxx…', zUp: true },
      hint: 'Откройте образ диска Xbox 360 (.iso) через «Открыть образ…»: файловая система XDVDFS читается прямо из образа, все пакеты SHGame/CookedXenon/*.xxx (big-endian, сжатие LZX) и кэши текстур Textures.tfc, CharTextures.tfc, Lighting.tfc подключатся сами. Персонажи и монстры — SkeletalMesh из parchetype_*_sf.xxx и monsterarchetype_*_sf.xxx с анимациями AnimSet из тех же пакетов (подбираются по именам костей), оружие — wpn_*_sf.xxx, отдельные меши — StaticMesh. Уровни — <пакет>/<пакет>.ue3lvl в каждом пакете уровня (StaticMesh, коллекции StaticMeshCollectionActor, BSP, ландшафт); у постоянных уровней глав (00_pe_prison, 00_pe_monastery, t00_pe_town…) есть пункт «+ подуровни» — вся глава со всеми потоковыми уровнями (десятки тысяч объектов: открывается 15–30 с). Текстуры Xbox 360 расплетаются из тайлинга Xenon, большие мипы берутся из .tfc; на уровнях текстуры ограничены 512×512.' },
    { id: 'ue3', group: 'Игры', title: 'Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…) — экспорт PSK/PSA', engine: 'unreal3', formats: ['unreal3-psk'], ui: pskUi, status: 'bridge',
      hint: 'Экспортируйте модель утилитой UModel (UEViewer) в PSK/PSKX (+ PSA для анимаций, текстуры в TGA/PNG) и выберите «Папку игры» с экспортом. Нативно читается Unreal Tournament 3 (отдельный пункт).' },
  ],
});
