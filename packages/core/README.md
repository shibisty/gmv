# @gmvjs/core — ядро Game Model Viewer

Ядро библиотеки чтения игровых моделей. Здесь нет ни одного игрового формата: только API плагинов, общие типы модели, реестр с автоопределением формата, сессия просмотра, архивы, текстуры и вспомогательная математика. Игры подключаются пакетами движков (`@gmvjs/xray-v1`, `@gmvjs/source1`…), рендер — пакетом `@gmvjs/renderer`.

Работает в браузере, в Web Worker (без DOM) и в Node ≥ 20. Только ESM, `sideEffects: false`.

## Установка

```sh
npm i @gmvjs/core
```

## Быстрый старт

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { gamebryoEngine } from '@gmvjs/gamebryo';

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
import { createRegistry } from '@gmvjs/core';
import { idtech3Engine } from '@gmvjs/idtech3';

const reg = createRegistry([idtech3Engine]);
const det = await reg.detect(file); // { format, confidence, candidates }
const model = await det!.format.load(file, { files: [file], archives: [], sibling: async () => null, readPath: async () => null });
```

## Свой движок

```ts
import { defineEngine, createRegistry, binary, type Model } from '@gmvjs/core';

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

Пакет движка по соглашению экспортирует `<id>Engine` из корня и по подпути на каждую игру: `@gmvjs/<движок>/<игра>` → `{ preset, engine }`, где `engine` — тот же движок, ограниченный пресетом этой игры (`pickGames(engine, id)`).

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

## Особенности API

- **`EnginePlugin.i18n`** — `{ en?: { title?, groups?, presets?: Record<id, { title?, hint?, archiveLabel?, motionLabel? }>, exporters?: Record<id, { title?, description?, fields? }> } }`. Реестр подключает тексты вместе с движком; `setLocale('en')`, затем `presetText` / `engineTitle` / `exporterText` отдают английские тексты.
- **`MotionKinds`** — виды анимаций по полю `kind` (в ядре `node` и `vertex`). Движок добавляет свой вид расширением интерфейса, и сужение по `m.kind` работает в коде приложения:

  ```ts
  declare module '@gmvjs/core/types' { interface MotionKinds { xray: XrayMotion } }
  ```
- **`pickGames(engine, ...ids)`** — движок только с выбранными пресетами и форматами, на которые они ссылаются (архивы, кодеки и выгрузка — все). На нём построены подпути `@gmvjs/<движок>/<игра>`. Два среза одного движка в одном реестре объединяются.
- **`Registry.presetAvailable(preset)`** — есть ли формат пресета в реестре. Пресет-мост с форматом другого пакета (`@gmvjs/source2/gltf`, `@gmvjs/cryengine3/dae` → `@gmvjs/assimp`) без него недоступен, но реестр не ломается.
- **Подпути модулей** `@gmvjs/core/<модуль>` (`binary`, `geometry`, `math`, `levelbuilder`, `images/dds`, `archives/common`…) — для пакетов движков.

## Зависимости

Нет.

## Лицензия

MIT
