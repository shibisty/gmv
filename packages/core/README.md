# @gmv/core — ядро Game Model Viewer

Ядро библиотеки чтения игровых моделей. Здесь нет ни одного игрового формата: только API плагинов, общие типы модели, реестр с автоопределением формата, сессия просмотра, архивы, текстуры и вспомогательная математика. Игры подключаются пакетами движков (`@gmv/xray`, `@gmv/valve`…), рендер — пакетом `@gmv/renderer`.

Работает в браузере, в Web Worker (без DOM) и в Node ≥ 20. Только ESM, `sideEffects: false`.

## Установка

```sh
npm i @gmv/core
```

## Быстрый старт

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { gamebryoEngine } from '@gmv/gamebryo';

const session = new ViewerSession(createRegistry([gamebryoEngine]), 'skyrimse');
session.on('status', ({ text, error }) => console[error ? 'error' : 'log'](text));
session.on('model', async ({ model }) => {
  for (let i = 0; i < model.meshes.length; i++) {
    const t = await session.resolveTexture(i); // { image, label, ok }
  }
});

await session.addArchives([meshesBsa, texturesBsa]);
await session.openEntry(session.archiveModels('chair').items[0]);
```

Только разбор файла, без сессии (Node, Worker):

```ts
import { createRegistry } from '@gmv/core';
import { idtechEngine } from '@gmv/idtech';

const reg = createRegistry([idtechEngine]);
const det = await reg.detect(file); // { format, confidence, candidates }
const model = await det!.format.load(file, { files: [file], archives: [], sibling: async () => null, readPath: async () => null });
```

## Свой движок

```ts
import { defineEngine, createRegistry, binary, type Model } from '@gmv/core';

export const myEngine = defineEngine({
  id: 'my',
  title: 'My Engine',
  formats: [{
    id: 'my-mesh', title: 'My mesh', engine: 'my', extensions: ['mym'], status: 'beta',
    sniff: (head) => (binary.hasMagic(head, 'MYM1') ? 1 : 0),
    load: async (main) => (await import('./parser')).parse(await main.arrayBuffer()) as Model,
  }],
  games: [{ id: 'my-game', group: 'Игры', title: 'My Game', engine: 'my', formats: ['my-mesh'] }],
  i18n: { en: { title: 'My Engine', presets: { 'my-game': { title: 'My Game' } } } },
});
```

Пакет движка по соглашению экспортирует `<id>Engine` из корня и по подпути на каждую игру: `@gmv/<движок>/<игра>` → `{ preset, engine }`, где `engine` — тот же движок, ограниченный пресетом этой игры (`pickGames(engine, id)`).

## Что внутри

| Модуль | Назначение |
|---|---|
| `types` | `Model`, `Mesh`, `Motion` (`NodeMotion`, `VertexMotion`, расширяемые движками), `SkeletonRuntime`, `Lightmap`, `ScreenFx`, `InstancedScene`, `Archive`, `VFile` |
| `plugin` | `defineEngine`, `EnginePlugin`, `FormatPlugin`, `ArchivePlugin`, `ImageCodec`, `TextureDictionaryPlugin`, `MaterialResolver`, `ExporterPlugin`, `GamePreset`; новое — `pickGames()` |
| `registry` | `Registry`, `createRegistry()`: сбор плагинов, автоопределение по расширению, пути и первым байтам, пресет по формату и маркерам папки |
| `session` | `ViewerSession`: файлы, «Папка игры», архивы, загрузка модели, текстуры, нормали, PBR, внешние анимации, события `status` / `model` / `preset`; `loadSameDirMotions` |
| `textures` | `TextureLibrary`: поиск текстур по имени во всех открытых архивах, декодирование через кодеки движков |
| `normals`, `surface` | касательные, распознавание упаковки карт нормалей (RGB / RG / AG), сведение PBR-карт |
| `skeleton` | `NodeSkeleton` — поза для иерархий узлов: ключи, слои, аддитивные дорожки, смешивание по сетке |
| `scene`, `levelbuilder` | дерево сцены, выбор лучом, перемещение экземпляров; сборка уровня из экземпляров по материалам |
| `archives` | `createArchive`, папка (`openFolder`), ZIP (`openZip`; PK3/PK4/IWD/PAK) |
| `codecs` | zlib / raw deflate (`DecompressionStream`) |
| `images` | DDS (DXT1–5, несжатые), TGA, PCX; декодеры BC4/BC5 (`decodeBC45`) и BC7 (`decodeBC7`) для движков |
| `writers` | ZIP, DDS (RGBA), OBJ + MTL (выгрузка `obj`) |
| `i18n` | `setLocale('ru' / 'en')`, `tr()`, `presetText()`, `engineTitle()`, `exporterText()`: английские тексты пресетов берутся из `EnginePlugin.i18n` |
| `diagnostics` | `buildDiagnostics`, `hexDump` — отчёт о неудачной загрузке |
| `binary`, `math`, `geometry` | чтение двоичных данных, матрицы и кватернионы, рамки и нормали |
| `builtin` | `coreEngine`: архив ZIP, кодеки DDS/TGA/PCX, выгрузка OBJ — подключается `createRegistry` всегда |

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

`src/index.ts` и `src/core/**` → `packages/core/src/` (~230 КБ) — кроме перечисленного ниже.

Уходят из ядра:

| Файл | Куда | Почему |
|---|---|---|
| `core/codecs/lzo.ts`, `core/codecs/lz4.ts` | `@gmv/codecs` | нужны нескольким движкам, но не ядру |
| `core/codecs/lzhuf.ts` | `@gmv/xray` | только X-Ray |
| `core/codecs/quicklz.ts` | `@gmv/metro` | только Metro |
| `core/codecs/jdlz.ts`, `core/codecs/eahuff.ts` | `@gmv/ea` | только Black Box |
| `core/motions.ts` (`autoLayers`, `XRAY_FX_PART`) | `@gmv/xray` | логика частей тела X-Ray |
| `i18n/en.ts` | по пакетам движков (`EnginePlugin.i18n`) | тексты игр живут рядом с игрой |

Приходит в ядро:

| Что | Откуда | Почему |
|---|---|---|
| `decodeBC45` → `images/bc45.ts` | `engines/rage/texture.ts` | общий BC4/BC5, им пользуются RAGE и Enfusion |

Тесты: `test/core.test.ts`, части `images.test.ts`, `normals.test.ts`, `surface.test.ts`, `scene.test.ts` без движков; проверки с движками — в `@gmv/all`.

## Изменения API при выделении (сделаны в `ext-mv` 09.11.2026)

1. **`EnginePlugin.i18n`** — `{ en?: { title?, groups?, presets?: Record<id, { title?, hint?, archiveLabel?, motionLabel? }>, exporters?: Record<id, …> } }`. `presetText` / `engineTitle` / `exporterText` читают тексты из реестра вместо общего словаря.
2. **`Motion` без X-Ray**: `XrayMotion` переезжает в `@gmv/xray`; в ядре остаются `NodeMotion`, `VertexMotion` и общий `EngineMotion { kind: string }` (свои виды анимации движок обрабатывает в своём `SkeletonRuntime`).
3. **`pickGames(engine, ...ids)`** — движок с подмножеством пресетов (и только нужными им форматами) для подпутей `@gmv/<движок>/<игра>`.
4. **Пресет с чужим форматом** (`valve/source2`, `cryengine/dae` → формат `assimp`): реестр помечает пресет недоступным, если формата нет, вместо ошибки.
5. Публичный экспорт `lz4Block` / `lz4Frame` переезжает в `@gmv/codecs` (в ядре — реэкспорт с пометкой `@deprecated` на одну минорную версию).

## Зависимости

Нет.
