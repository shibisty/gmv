// Unreal Engine 2: natively, Lineage II packages (.usx/.utx/.ukx, .unr maps); any UE2 game via ActorX export (PSK/PSKX/PSA).
// The PSK bridge is shared by all versions: pskFormat() and @gmvjs/unreal2/psk are used by the @gmvjs/unreal1, unreal3, unreal4, unreal5 packages.
import { baseName, hasMagic, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type FormatPlugin, type GamePreset } from '@gmvjs/core/plugin';
import type { TextureLibrary, TextureSource } from '@gmvjs/core/textures';
import { EN } from './i18n';

/** UI of the PSK bridge presets. */
export const pskUi: GamePreset['ui'] = { motionLabel: '+ .psa', zUp: true };

/** Material name -> likely texture names (M_/MI_ -> T_ + _D/_BaseColor…). */
export function guessTexture(mat: string, lib: TextureLibrary): TextureSource | null {
  const base = baseName(mat).toLowerCase().replace(/\.[^.]+$/, ''), stem = base.replace(/^(mi|m|mat)_/, '');
  const names = new Set<string>();
  for (const b of [base, stem, 't_' + stem]) for (const s of ['', '_d', '_diffuse', '_basecolor', '_albedo', '_color', '_bc', '_df']) names.add(b + s);
  for (const n of names) { const f = lib.find(n); if (f) return f; }
  return null;
}

/** ActorX PSK/PSKX (+ PSA) format for engine version N: id "<engine>-psk". */
export function pskFormat(engine: string): FormatPlugin {
  return {
    id: `${engine}-psk`, title: 'ActorX PSK/PSKX', engine, extensions: ['psk', 'pskx'], motionExtensions: ['psa'], status: 'bridge',
    sniff: (h) => (hasMagic(h, 'ACTRHEAD') ? 1 : 0.2),
    load: async (main) => (await import('./psk')).loadPsk(await main.arrayBuffer()),
    resolveTexture: async (mesh, _m, lib) => (mesh.texture ? guessTexture(mesh.texture, lib) : null),
  };
}

/** Chaos Theory Versus compressed package (.sdc map, .utc textures): [u32 unpacked, u32 packed] + a zlib stream. */
const sdcHead = (h: Uint8Array): boolean => h.length >= 10 && h[8] === 0x78 && ((h[8]! << 8) | h[9]!) % 31 === 0 && u32le(h, 4) > 0 && u32le(h, 0) >= u32le(h, 4);

export const unreal2Engine: EnginePlugin = defineEngine({
  id: 'unreal2',
  title: 'Unreal Engine 1–2',
  i18n: { en: EN },
  archives: [
    {
      id: 'ue2', title: 'Пакеты Unreal Engine 1–2 (.usx, .utx, .ukx, .u; Lineage II — с расшифровкой; Chaos Theory Versus .utc)', engine: 'unreal2', extensions: ['usx', 'utx', 'ukx', 'u', 'utc', 'upx'],
      sniff: (h, name) => ((u32le(h, 0) === 0x9e2a83c1 && ((h[4]! | (h[5]! << 8)) <= 290 || u32le(h, 40) === 0x0ff0adde)) || /^L\0i\0n\0e\0a\0g\0e\x002\0V\0e\0r\0/.test(String.fromCharCode(...h.subarray(0, 22))) || (/\.utc$/i.test(name ?? '') && sdcHead(h)) ? 1 : 0),
      // in the "Game folder" packages open by themselves: only the header and tables are read, objects on selection
      openFromFolder: (_h, name) => /\.(usx|utx|ukx|u|utc|upx)$/i.test(name),
      open: async (file) => (await import('./ue2archive')).openUe2Package(file),
    },
    {
      id: 'umd', title: 'Splinter Cell: контейнеры пакетов (Chaos Theory System/dynamic-pc.umd, Conviction src/system/UMDS/*.umd)', engine: 'unreal2', extensions: ['umd'],
      // Conviction: the texture data of the levels (.ass) comes along with the containers
      companionExtensions: ['ass'],
      // the directory is read from the end (Chaos Theory) or the start (Conviction EPCK) of the file; objects on selection
      openFromFolder: true,
      open: async (file, siblings) => (await import('./umd')).openUmd(file, siblings),
    },
    {
      id: 'scda-lnc', title: 'Splinter Cell: Double Agent — потоки одиночной игры (.ulnc, .tlnc, Common.lin с журналами .hlnc / .hln)', engine: 'unreal2', extensions: ['ulnc', 'tlnc', 'lin'],
      companionExtensions: ['hlnc', 'hln'],
      // LowResTex (*_S.tlnc) repeats HighResTex in smaller mips
      openFromFolder: (_h, name) => !/_s\.tlnc$/i.test(name),
      open: async (file, siblings) => (await import('./lnc')).openLinear(file, siblings),
    },
  ],
  codecs: [{ id: 'ue2-texture', extensions: ['utex'], decode: async (buf) => (await import('./ue2archive')).unpackRgba(buf) }],
  formats: [
    {
      id: 'ue2-staticmesh', title: 'Unreal Engine 2: StaticMesh (из пакета .usx)', engine: 'unreal2', extensions: ['ue2sm'], status: 'beta',
      load: async (main) => (await import('./ue2mesh')).loadUe2StaticMesh(main),
    },
    {
      id: 'ue2-map', title: 'Unreal Engine 2: карта (.unr, .ut2, .un2, .scl, .sdc — ландшафт и StaticMesh)', engine: 'unreal2', extensions: ['unr', 'ut2', 'un2', 'scl', 'sdc', 'sds'], status: 'beta',
      sniff: (h) => ((u32le(h, 0) === 0x9e2a83c1 && (h[4]! | (h[5]! << 8)) < 300) || /^L\0i\0n\0e\0a\0g\0e\x002\0/.test(String.fromCharCode(...h.subarray(0, 16))) || sdcHead(h) ? 1 : 0),
      load: async (main) => (await import('./ue2map')).loadUe2Map(main),
    },
    {
      id: 'ue2-skeletalmesh', title: 'Unreal Engine 2: SkeletalMesh с анимациями (из пакета .ukx)', engine: 'unreal2', extensions: ['ue2skm'], status: 'beta',
      load: async (main, ctx) => (await import('./ue2mesh')).loadUe2SkeletalMesh(main, ctx),
    },
    {
      id: 'ue2-lego', title: 'Splinter Cell: Conviction: NPC в сборе (LegoPreset из animations/legopresets/*.ulx)', engine: 'unreal2', extensions: ['ue2lego'], status: 'beta',
      load: async (main, ctx) => (await import('./leadlego')).loadLeadLego(main, ctx),
    },
    {
      id: 'ue1-lodmesh', title: 'Unreal Engine 1: LodMesh/Mesh с вершинной анимацией (из пакета .u; VertMesh UE2)', engine: 'unreal2', extensions: ['ue1lm'], status: 'beta',
      load: async (main, ctx) => (await import('./ue1mesh')).loadUe1Mesh(main, ctx),
    },
    {
      id: 'golem-gem', title: 'Unreal II: модели Golem (.gem — персонажи, существа, оружие)', engine: 'unreal2', extensions: ['gem'], status: 'beta',
      sniff: (h) => (u32le(h, 0) === 0x4d45474c ? 1 : 0),
      load: async (main, ctx) => (await import('./gem')).loadGem(main, ctx),
    },
    pskFormat('unreal2'),
  ],
  games: [
    { id: 'lineage2', group: 'Игры', title: 'Lineage II (Unreal Engine 2) — статика, персонажи и монстры', engine: 'unreal2', formats: ['ue2-staticmesh', 'ue2-skeletalmesh', 'ue2-map'], status: 'beta', markers: ['System/l2.exe', 'StaticMeshes', 'SysTextures'],
      ui: { archives: true, archiveExts: ['usx', 'utx', 'ukx'], archiveLabel: 'Открыть пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку клиента с StaticMeshes, Animations, Textures, SysTextures) — пакеты расшифруются и подключатся сами. Статика — объекты StaticMesh из .usx, персонажи и монстры — SkeletalMesh из .ukx с анимациями своего пакета; текстуры и материалы (Shader, FinalBlend) — из .utx. Карты MAPS/xx_yy.unr — ландшафт со слоями и все StaticMeshActor (меши и текстуры берутся из открытых пакетов). Поддержано шифрование Lineage2Ver111/121 (Prelude, C1–C4); RSA поздних хроник (Ver41x) — нет.' },
    { id: 'ut2004', group: 'Игры', title: 'Unreal Tournament 2004 — персонажи, оружие, техника, статика и карты', engine: 'unreal2', formats: ['ue2-staticmesh', 'ue2-skeletalmesh', 'ue2-map', 'ue1-lodmesh'], status: 'beta', markers: ['System/UT2004.exe', 'StaticMeshes', 'Animations'],
      ui: { archives: true, archiveExts: ['usx', 'utx', 'ukx'], archiveLabel: 'Открыть пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку UT2004 с Animations, StaticMeshes, Textures, Maps): пакеты подключатся сами. Персонажи, оружие и техника — SkeletalMesh из .ukx с анимациями, статика — StaticMesh из .usx, текстуры и материалы — из .utx. Карты Maps/*.ut2 — BSP-геометрия уровня, ландшафт, все StaticMeshActor и актёры, берущие меш из своего класса в System/*.u (зарядники, базы оружия, пикапы, оружейные шкафы); на базах стоят предметы, которые появляются при запуске (оружие по WeaponType, аптечки и усилители по PowerUp), на фабриках Onslaught — их техника (SkeletalMesh в позе привязки, нужны Animations/ONS*.ukx), двери и лифты из брашей — в начальном положении. Вершинные модели VertMesh (монстры SkaarjPack, флаги, эффекты) — из System/*.u.' },
    { id: 'unreal2-awakening', group: 'Игры', title: 'Unreal II: The Awakening — персонажи, существа, оружие, статика, карты', engine: 'unreal2', formats: ['golem-gem', 'ue2-staticmesh', 'ue2-skeletalmesh', 'ue2-map'], status: 'beta', markers: ['System/Unreal2.exe', 'StaticMeshes'],
      ui: { archives: true, archiveExts: ['usx', 'utx', 'ukx'], archiveLabel: 'Открыть пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Unreal II с StaticMeshes, textures, Maps): пакеты подключатся сами. Персонажи и существа — модели Golem Meshes/*/*.gem с текстурами .dds рядом, скелетом и анимациями (у морпехов, наёмников и скаарджей — общие из Meshes/Characters/Biped/*Anims.gem, подключаются сами: набор, на который ссылаются скрипты чертежа, другой — в выборе «Анимации»). Чертежи персонажей собирают тело с головами, шлемами и бронёй из соседних .gem (выбор «Персонаж» и параметров вроде Head). Оружие, турели и корабли собираются по чертежам Golem: детали StaticMesh из StaticMeshes/*.usx на костях скелета, от первого лица — с руками PlayerHand.gem и общими анимациями рук и оружия (выбор сборки: FP / TP). Статика — StaticMesh из .usx, карты Maps/*.un2 — BSP, ландшафт и StaticMeshActor.' },
    { id: 'splinter-cell', group: 'Игры', title: 'Splinter Cell (Unreal Engine 2) — персонажи, анимации, статика и карты', engine: 'unreal2', formats: ['ue2-staticmesh', 'ue2-skeletalmesh', 'ue2-map'], status: 'beta', markers: ['system/splintercell.exe', 'staticmeshes', 'animations'],
      ui: { archives: true, archiveExts: ['usx', 'utx', 'ukx'], archiveLabel: 'Открыть пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Splinter Cell с animations, staticmeshes, textures, maps, system): пакеты подключатся сами. Персонажи и техника — SkeletalMesh из animations/*.ukx с анимациями (сжатые треки Splinter Cell), статика — StaticMesh из staticmeshes/*.usx, текстуры и материалы — из textures/*.utx. Карты maps/*.scl — BSP уровня, все StaticMeshActor и актёры с мешами своего класса из system/*.u.' },
    { id: 'splinter-cell-ct', group: 'Игры', title: 'Splinter Cell: Chaos Theory (Unreal Engine 2.5) — персонажи, анимации, статика и карты (одиночная игра и Versus)', engine: 'unreal2', formats: ['ue2-staticmesh', 'ue2-skeletalmesh', 'ue2-map'], status: 'beta', markers: ['System/dynamic-pc.umd', 'Data/Maps'],
      ui: { archives: true, archiveExts: ['umd', 'usx', 'utx', 'ukx', 'utc'], archiveLabel: 'Открыть пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Chaos Theory с Data и System): пакеты одиночной игры лежат в контейнере System/dynamic-pc.umd и подключаются сами. Статика — StaticMesh (упакованные вершины, полосы треугольников), материалы SCX_* с базовой текстурой; персонажи и техника — SkeletalMesh с анимациями (наборы NPC.ukx, ESam.ukx подбираются по скелету); карты Data/Maps/*.scl — BSP, статика и актёры. Мультиплеер Versus — откройте папку Versus отдельно: пакеты Packages/* (имена и строки зашифрованы, карты .sdc и текстуры .utc сжаты zlib), шпионы и наёмники из Animations/SPerso.ukx с анимациями.' },
    { id: 'splinter-cell-da', group: 'Игры', title: 'Splinter Cell: Double Agent (Unreal Engine 2.5) — одиночная кампания (уровни, персонажи с анимациями) и мультиплеер', engine: 'unreal2', formats: ['ue2-staticmesh', 'ue2-skeletalmesh', 'ue2-map'], status: 'beta', markers: ['SCDA-Online/Packages', 'SCDA-Offline/System/Common.lin'],
      ui: { archives: true, archiveExts: ['ulnc', 'tlnc', 'lin', 'usx', 'utx', 'ukx', 'upx'], archiveLabel: 'Открыть потоки или пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Double Agent). Одиночная кампания (SCDA-Offline) хранится не пакетами, а потоками линейной загрузки: System/*.ulnc (уровень), System/HighResTex/*.tlnc (текстуры уровня), System/Common.lin и HighResTex/CommonTex.lin (общие пакеты) — каждый с журналом .hlnc / .hln рядом. По журналу из потока собираются куски исходных пакетов (карта .unr, статика .usx, текстуры .utx, персонажи .ukx), один пакет набирается из всех открытых потоков; в списке — объекты, чьи данные есть в потоках. Карты — Maps/*.unr в потоке своего уровня: BSP, статика, NPC в позе привязки; материалы Unreal3Material ведут к цветовой карте (…_d). Персонажи — SkeletalMesh из Animations/*.ukx (ESam, npc, Female, Moss…) с анимациями тела (наборы подбираются по скелету; лицевые наборы пока не читаются). Мультиплеер (SCDA-Online): пакеты Packages/* (версии 174–275: ссылки на имена с хешем, свойства актёров в структурах MS_*); шпионы, наёмники и оружие — _Common/Animations (SC4_PERSO.ukx, SC4_Weapon.ukx); карты */MapsPC/*_VS.sds.' },
    { id: 'splinter-cell-conviction', group: 'Игры', title: 'Splinter Cell: Conviction (Ubisoft LEAD, Unreal Engine 2.5) — персонажи, анимации, статика и карты', engine: 'unreal2', formats: ['ue2-lego', 'ue2-staticmesh', 'ue2-skeletalmesh', 'ue2-map'], status: 'beta', markers: ['src/system/UMDS/Conviction.umd'],
      ui: { archives: true, archiveExts: ['umd'], archiveLabel: 'Открыть .umd…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Conviction с src/system/UMDS): контейнеры .umd (страницы сжаты LZX Xbox 360) подключатся сами. Пакеты в них разрежены — в каждом уровне только нужные ему части, заголовки общих пакетов лежат в Conviction.umd, поэтому .umd открываются вместе. Статика — StaticMesh из staticmeshes/*.usx (геометрия в объектах LeadMesh, по секциям); в списке только меши, чьи данные есть в открытых контейнерах. Текстуры: материал секции → его LeadMaterial в textures/*.utx → цветовая карта по идентификатору в .ass рядом с .umd (DXT1/DXT5/L8). Карты maps/*.unr (в контейнере своего уровня) — все актёры со StaticMesh (StaticMeshActor, объекты GI_*, физические тела); BSP в уровнях нет; NPC стоят на картах по своим пресетам LegoPreset в позе привязки. Персонажи и части NPC — SkeletalMesh из animations/*.ukx со скелетом (кости в самом объекте, big-endian) и текстурами. Анимации — из data/AnimationsBundle/Pc/**/Animations.bundle (имена — в .bundleDebugInfo рядом): Сэму — клипы sam_* и сцены уровней с ним, NPC — остальные клипы тела; читаются при выборе. Повороты костей тела упакованы в 32 бита, корень идёт по пути персонажа от начала клипа; лицо в этих клипах не анимируется. NPC в сборе — пресеты LegoPreset из animations/legopresets/*.ulx (записи .ue2lego): голова, торс, руки, ноги и обувь на общем скелете, кепки, очки и снаряжение на своих костях, с анимациями NPC.' },
    { id: 'splinter-cell-blacklist', group: 'Игры', title: 'Splinter Cell: Blacklist (Ubisoft LEAD, Unreal Engine 2.5) — статика, персонажи с анимациями и карты', engine: 'unreal2', formats: ['ue2-staticmesh', 'ue2-skeletalmesh', 'ue2-map'], status: 'beta', markers: ['src/SYSTEM/UMDs/Blacklist.umd'],
      ui: { archives: true, archiveExts: ['umd'], archiveLabel: 'Открыть .umd…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Blacklist с src/SYSTEM/UMDs) или нужные .umd вместе с их .ass: контейнеры устроены как в Conviction (EPCK, страницы LZX Xbox 360, разреженные пакеты), но данные не закрыты XOR, а пакеты — версии 102. Геометрия мешей (LeadMesh) и текстуры лежат в .ass рядом с .umd уровня; ресурс находится по CRC-32 пути объекта «пакет.группа.имя». Статика — StaticMesh из staticmeshes/*.usx, в списке только меши, чьи данные есть в открытых контейнерах; карты maps/*.unr — все актёры со StaticMesh. Персонажи, части снаряжения и оружие — SkeletalMesh из animations/*.ukx (в основном в несжатых PEC-Main.umd и PEC-ADV.umd с их .ass) со скелетом и текстурами; анимации — из data/AnimationsBundle/PC/**/Animations.bundle (клипы сжаты LZX, имён у них нет: в списке папка бандла и хеш, например SamStand/1a2b3c4d; Сэму — папки Sam*, остальным — npc*, Civ, Common, Multi, ADV, COOP; клипы тела отбираются по маскам костей); персонажи собраны из частей (голова, торс, штаны, перчатки…), каждая часть — отдельная запись. Уровни разбиты на несколько .umd (…_Global_00_strm, _01_strm_a/b…): открывайте их вместе.' },
    { id: 'unreal-gold', group: 'Игры', title: 'Unreal Gold (Unreal Engine 1) — монстры, оружие, предметы, карты', engine: 'unreal2', formats: ['ue1-lodmesh', 'ue2-map'], status: 'beta', markers: ['System/Unreal.exe', 'System/UnrealShare.u'],
      ui: { archives: true, archiveExts: ['u', 'utx', 'unr'], archiveLabel: 'Открыть пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Unreal / Unreal Gold с System, Textures, Maps): пакеты подключатся сами. Монстры, оружие и предметы — LodMesh из System/*.u (UnrealShare, UnrealI, UPak) с вершинной анимацией (скины, которые задаёт класс, подбираются по классам с этим мешем) и текстурами пакета; карты Maps/*.unr — BSP-геометрия уровня с текстурами из Textures/*.utx двери, лифты и платформы (Mover) в начальном положении и актёры с мешами (декорации, предметы, монстры) в первом кадре своей анимации: меш, скины и масштаб берутся из классов System/*.u. Процедурные текстуры (огонь, вода) показываются неподвижными.' },
    { id: 'ut99', group: 'Игры', title: 'Unreal Tournament (UT99, Unreal Engine 1) — персонажи, оружие, карты', engine: 'unreal2', formats: ['ue1-lodmesh', 'ue2-map'], status: 'beta', markers: ['System/UnrealTournament.exe', 'System/Botpack.u'],
      ui: { archives: true, archiveExts: ['u', 'utx', 'unr'], archiveLabel: 'Открыть пакеты…', zUp: true },
      hint: 'Откройте «Папку игры» (папку Unreal Tournament с System, Textures, Maps): пакеты подключатся сами. Персонажи, оружие и предметы — LodMesh из System/*.u (Botpack, UnrealShare, UnrealI) с вершинной анимацией; скины, которые задаёт класс (Skin, MultiSkins, у игроков — DefaultSkinName из Textures/*Skins.utx), подбираются по классам с этим мешем, класс можно выбрать; карты Maps/*.unr — BSP-геометрия уровня с текстурами из Textures/*.utx двери, лифты и платформы (Mover) в начальном положении и актёры с мешами (декорации, предметы, монстры) в первом кадре своей анимации: меш, скины и масштаб берутся из классов System/*.u. Процедурные текстуры (огонь, вода) показываются неподвижными.' },
    { id: 'ue2', group: 'Игры', title: 'Unreal Engine 2 (UT2004, Splinter Cell, Postal 2…) — экспорт PSK/PSA', engine: 'unreal2', formats: ['unreal2-psk'], ui: pskUi, status: 'bridge',
      hint: 'Экспортируйте модель утилитой UModel (UEViewer) в PSK/PSKX (+ PSA для анимаций, текстуры в TGA/PNG) и выберите «Папку игры» с экспортом. Нативно читаются пакеты Lineage II, UT2004 и Unreal II (отдельные пункты).' },
  ],
});
