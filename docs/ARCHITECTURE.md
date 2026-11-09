# Архитектура gmv

Библиотека gmv — пакеты `@gmvjs/*`: ядро `@gmvjs/core` с API плагинов, по пакету на движок (игра — подпуть пакета, например `@gmvjs/xray-v1/cop`), WebGL2-рендерер `@gmvjs/renderer` и служебные пакеты (`@gmvjs/codecs`, `@gmvjs/collada`, `@gmvjs/assimp`, `@gmvjs/all`, `@gmvjs/test-utils`). Список пакетов и команды — в [README](../README.md), как библиотека выделялась из расширения — в [SPLIT.md](SPLIT.md). Браузерное расширение Game Model Viewer — отдельный репозиторий `ext-mv`, он подключает пакеты из соседней папки `../gmv`.

```
gmv/
├─ packages/
│  ├─ core/        @gmvjs/core: типы, плагины, реестр, сессия, архивы ZIP/папка, zlib, DDS/TGA/PCX/BC, i18n, математика
│  ├─ renderer/    @gmvjs/renderer: Renderer, OrbitCamera, ModelViewer
│  ├─ codecs/      @gmvjs/codecs: LZO, LZ4
│  ├─ collada/     @gmvjs/collada: быстрый разбор .dae
│  ├─ assimp/      @gmvjs/assimp: мост assimpjs
│  ├─ <движок>/    @gmvjs/<движок>: src/index.ts (лёгкое описание) + разборщики (грузятся лениво),
│  │               src/i18n.ts (английские тексты), src/games/<игра>.ts (подпуть @gmvjs/<движок>/<игра>), test/
│  ├─ all/         @gmvjs/all: allEngines, standalone.ts (GMV.mount), интеграционные тесты, examples/
│  └─ test-utils/  @gmvjs/test-utils (не публикуется): построители синтетических файлов для тестов
├─ scripts/        build-package.mjs (один пакет), build-packages.mjs (все, по зависимостям)
├─ tools/          smoke, peek, render-ppm, экспорт X-Ray, ретаргетинг и проверки на файлах игр
└─ docs/           ARCHITECTURE.md, SPLIT.md
```

## Пакеты при разработке и в сборке

- В `exports` каждого пакета первое условие — `gmv-source` → `src/*.ts`. Его включают `tsconfig.base.json` (`customConditions`), корневые `vite.config.ts` / `vitest.config.ts` и сборка расширения. Поэтому при разработке, в тестах и в расширении пакеты берутся прямо из исходников, без сборки библиотеки. Связи `node_modules/@gmvjs/*` → `packages/*` создаёт `npm install` (workspaces).
- Публикуемая сборка — `npm run build:lib` (`scripts/build-packages.mjs`). Каждый пакет собирается отдельно, в порядке зависимостей: ES-модули по файлам (Vite, `preserveModules`, другие `@gmvjs/*` — внешние) и `.d.ts` (tsc без условия `gmv-source`, то есть по `dist` соседей).
- Ядро открывает модули подпутями `@gmvjs/core/<модуль>` (`binary`, `geometry`, `levelbuilder`, `images/dds`…) — для пакетов движков. Движки открывают только `.` и подпути игр.
- Исходник пакета импортирует другой пакет только по имени (`@gmvjs/core/…`, `@gmvjs/codecs`, `@gmvjs/collada`, `@gmvjs/assimp`), никогда не относительным путём. Тестам можно заглядывать в исходники соседа (`../../xray-v1/src/ogf`): они не публикуются.

## Слои

```
 UI (расширение ext-mv, страница, другое приложение)
   │  события status/preset/model/motions/textures
   ▼
 ViewerSession ── TextureLibrary ── Archive[] (zip, bsa, vpk, img, pak, bigf, pbo, folder)
   │                  ▲
   │ detect()         │ resolveTexture(): правила движка (.vmt, .mtr, .mtl, .mat, M_->T_)
   ▼                  │
 Registry ── EnginePlugin[] ── FormatPlugin / ArchivePlugin / ImageCodec / TextureDictionaryPlugin / MaterialResolver / GamePreset
   │
   ▼
 Model { meshes, skeleton: SkeletonRuntime, motions, bounds, info, animate?, loadMotions? }
   │
   ▼
 ModelViewer -> Renderer (WebGL2, скининг в шейдере)
```

**Ядро не знает ни одного игрового формата.** Всё специфичное лежит в плагинах. В ядре есть только общие вещи: ZIP, «Папка игры», zlib, DDS/TGA/PCX, декодеры BC4/BC5/BC7, матрицы, нормали, `NodeSkeleton`, сессия, i18n. Распаковщики LZO и LZ4 — в `@gmvjs/codecs`, распаковщики одного движка — в нём самом.

## Интерфейс расширения (`@gmvjs/core`, `src/plugin.ts`)

```ts
interface EnginePlugin {
  id: string; title: string;
  formats?: FormatPlugin[];            // модели
  archives?: ArchivePlugin[];          // контейнеры
  codecs?: ImageCodec[];               // текстуры (VTF…)
  dictionaries?: TextureDictionaryPlugin[]; // словари текстур (TXD, YTD); parse может быть async
  materials?: MaterialResolver[];      // текстура по имени материала для любого формата (.mtr, .mat, *.materials.json)
  games?: GamePreset[];                // пресеты игр для списка
  i18n?: { en?: EngineTexts };         // английские тексты пресетов, групп и выгрузки (русские — в самих полях)
}
// pickGames(engine, ...ids) — срез движка по играм (подпуть @gmvjs/<движок>/<игра>); два среза одного движка в реестре объединяются.
// MotionKinds — виды анимаций; движок добавляет свой через declare module '@gmvjs/core/types' (так сделан X-Ray).

interface FormatPlugin {
  id; title; engine; extensions; motionExtensions?; status?: 'stable'|'beta'|'bridge';
  pathPattern?: RegExp;                                 // модели по пути без своего расширения: MeshCache/*, classes/trucks/*.xml
  sniff?(head: Uint8Array, name): number;               // 0..1 по первым 256 байтам; 0 — «точно не я»
  load(main: VFile, ctx: LoadContext): Promise<Model>;  // ctx.files, ctx.archives, ctx.sibling(), ctx.readPath()
  resolveTexture?(mesh, model, lib: TextureLibrary): Promise<VFile | null>;
  afterLoad?(ctx: AfterLoadContext): Promise<void>;     // одноимённый .txd, анимации из папки…
}
```

Правила:

1. `index.ts` движка лёгкий. В нём описание, сигнатуры и пресеты, а парсер подключается через `await import('./parser')`. Поэтому в расширении код движка загружается только при первом открытии его формата.
2. Движок импортирует только `@gmvjs/core` (и при необходимости `@gmvjs/codecs`, `@gmvjs/collada`, `@gmvjs/assimp`), другие движки не импортирует. HPL зависит от `@gmvjs/assimp`, Torque3D — от `@gmvjs/collada`. Исключение — версии одного семейства: новая берёт код старой по её подпутям (`@gmvjs/creation1` → `@gmvjs/gamebryo/load`, `@gmvjs/idtech3` → `@gmvjs/idtech2/frames`, `@gmvjs/real-virtuality4` → `@gmvjs/real-virtuality3/load`, `@gmvjs/unreal1/3/4/5` → `pskFormat` из `@gmvjs/unreal2`, `@gmvjs/cryengine3` → `resolveCryMtl` из `@gmvjs/cryengine1`). Их `sniff` делят файлы по версии в заголовке: NIF — bsver ≥ 83, BSA — v105, P3D — ODOL ≥ 68, CGF — CrCh против CryTek.
3. Пресет может ссылаться на форматы другого движка. Например, `source2` (`@gmvjs/source2/gltf`) открывает glTF через `assimp`.
4. Загрузчик возвращает `Model` единого вида: Float32 атрибуты, по 4 кости и 4 веса на вершину, индексы Uint16 или Uint32.

### Автоопределение (`Registry.detect`)

1. Кандидаты подбираются по расширению. Если подходящего расширения нет, проверяются сигнатуры всех форматов: файл без расширения тоже откроется.
2. Каждый кандидат получает оценку. Совпадение расширения даёт 0.5, `sniff` добавляет до 0.5, принадлежность к текущему пресету — ещё 0.25. Если `sniff` вернул 0, кандидат исключается.
3. Результат содержит формат, уверенность и список кандидатов. Список пригодится для будущего окна выбора из 2–3 вариантов.

Так решаются конфликты расширений. `.mdl` бывает Quake (`IDPO`), GoldSrc (`IDST` v10) и Source (`IDST` v44–49, 2531); `.nif` — Gamebryo и Creation 1 (по bsver), `.p3d` — Real Virtuality 3 и 4 (по версии ODOL), `.psk` — Unreal 1–5 (одинаков, решает пресет: порядок кандидатов — по оценке без потолка 1), `.pak` бывает Quake (`PACK`) и CryEngine (ZIP). Если загружается модель чужого пресета, сессия сама переключает пресет.

### Сессия (`ViewerSession`)

Сессия хранит состояние без DOM: пресет, архивы, текстуры, модель, анимации и ручные текстуры мешей. Метод `addFiles()` раскладывает набор файлов на архивы, словари, картинки, анимации и модель. Последняя неудачная загрузка остаётся в `lastFailure`, по ней строится `buildDiagnostics()`: файл, формат, сигнатура и hex-дамп заголовка.

### Рендерер

`Renderer` — это порт прежнего `renderer.js` на TypeScript. Скининг выполняется в вершинном шейдере, матрицы костей хранятся в RGBA32F-текстуре. Добавлены `dispose()`, `setMeshVisible()` и темы (`DARK_THEME`, `LIGHT_THEME`). `ModelViewer` объединяет холст, камеру с мышью, цикл анимации и проигрывание (`state.speed/loop/invert`).

## Сборные модели и виртуальные файлы

Некоторые игры описывают модель не одним файлом, а конфигом, который ссылается на десятки других. Такие загрузчики получают `ctx.archives` и собирают модель сами:

- **BeamNG** (`torque3d-pc`): `.pc` → дерево слотов `jbeam` → `flexbodies` из `.dae` (`@gmvjs/collada` — быстрый разбор с выбором узлов по имени) с `pos/rot/scale` и `nodeOffset`.
- **Arma** (`rv3-class`, `rv4-class`): архив PBO при открытии добавляет **виртуальные файлы** `config/<вид>/<класс>.armacfg` (по одному на класс CfgVehicles/CfgWeapons). Их видно в списке моделей; загрузчик сливает `config.bin` всех открытых PBO (`rap.ts`, наследование классов) и собирает солдата (форма + `linkedItems`) или оружие (обвес в прокси слотов).
- **GTA V** (`rage-yft`): у персонажа `.yft` содержит только скелет — модель собирается из компонентов `*_000_*.ydd` рядом.
- **MudRunner / SnowRunner** (`spintires-truck`): `classes/trucks/*.xml` → кузов, колёса (`_templates`, `WheelsSet`), навесные модели.

## Инструменты

- `npm run smoke -- <папки|архивы> [--limit N] [--budget сек] [--only ext,…]` — прогон всех моделей через `ViewerSession` в Node, отчёт по форматам и ненайденным текстурам.
- `npm run peek -- <папки|архивы> --load <путь> [--preset id] [--ppm файл]` — одна модель: сведения, текстуры по мешам и программный рендер в PPM (`tools/render-ppm.ts`) для проверки без браузера.

## Тесты

- `npm test` — Vitest, Node. Покрыты ядро, кодеки, картинки, архивы, реестр и автоопределение, сессия (сценарии «архив → модель → текстура»), форматы на синтетических файлах (`@gmvjs/test-utils`; тесты лежат в `packages/<пакет>/test/`, межпакетные — в `packages/all/test/`), мост assimp на **настоящем** assimpjs.
- Проверка в браузере (WebGL, CSP расширения) — e2e-тесты расширения в `ext-mv`.
- `npm run check` — типы, тесты и сборка всех пакетов.

## Как добавить движок

Пакет называется по движку (не по издателю или серии): `@gmvjs/<движок>` → подпуть `/<игра>`. Если у движка есть версии, номер входит в имя: слитно, когда он часть имени движка (`unreal2`, `idtech3`, `cryengine1`, `source2`, `hpl2`, `real-virtuality4`), через `-v`, когда это версия продукта (`xray-v1`, `renderware-v3`); без номера — если публичных номеров нет (`4a`, `rage`, `gamebryo`). Одна версия — один пакет; общий код версий живёт в старшей по возрасту и экспортируется подпутём. Мост через экспорт — подпуть в пакете своего движка (`@gmvjs/iw/cod`, `@gmvjs/unreal4/ue4`). `id` движка совпадает с именем пакета; префикс `id` формата — семейство движка (`source-mdl`, `creation-nif`, `idtech-md3`, `4a-level`), с номером — только если формат есть в нескольких пакетах-версиях (`rv3-p3d` / `rv4-p3d`, `cry1-cgf` / `cry3-cgf`, `hpl1-dae` / `hpl2-dae`, `unreal4-psk`).

1. Создайте пакет `packages/<id>/` по образцу соседнего (`package.json` с `exports` и условием `gmv-source`, `tsconfig.json`, `tsconfig.build.json`, `README.md`) и `src/index.ts` с `defineEngine({...})`: форматы, архивы, пресеты, `sniff`, `i18n`.
2. Положите разборщик рядом и подключайте его лениво из `load`.
3. На каждую игру — `src/games/<игра>.ts` (`pickGames`) и запись в `exports`. Тест в `@gmvjs/all` проверит, что подпуть есть у каждого пресета.
4. Добавьте движок в `packages/all/src/index.ts` (`allEngines`) и в зависимости `@gmvjs/all`. От места в списке зависит порядок пресетов. Затем `npm install` — он свяжет новый пакет.
5. Напишите построитель синтетического файла в `@gmvjs/test-utils` и тест в `packages/<id>/test/`. Тест целостности реестра сам проверит id, ссылки пресетов на форматы и что у формата есть расширение или `pathPattern`.
6. Проверьте на настоящих файлах (папка игры у вас на диске): `npm run smoke` и `npm run peek -- … --ppm out.ppm`.
