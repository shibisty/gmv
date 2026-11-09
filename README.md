# gmv — Game Model Viewer

Библиотека чтения игровых моделей, карт, текстур и анимаций на TypeScript: небольшое ядро и по пакету на каждый игровой движок. Работает в браузере, в Web Worker и в Node ≥ 20. К ней прилагается WebGL2-рендерер. На этой библиотеке построено браузерное расширение Game Model Viewer (Chrome / Firefox) — отдельный репозиторий `ext-mv`.

Пакеты публикуются в scope `@gmv`:

- `@gmv/core` — ядро;
- `@gmv/<движок>` — движок со всеми его играми;
- `@gmv/<движок>/<игра>` — подпуть пакета движка: одна игра (пресет и движок, ограниченный этой игрой). Например, `@gmv/xray/cop`, `@gmv/valve/vtmb`.

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { ModelViewer } from '@gmv/renderer';
import cop from '@gmv/xray/cop';

const viewer = new ModelViewer(canvas);
const session = new ViewerSession(createRegistry([cop.engine]), cop.preset.id);
session.on('model', ({ model }) => viewer.setModel(model));
viewer.start();
```

## Пакеты

### Основа

| Пакет | Что | Зависит от |
|---|---|---|
| [`@gmv/core`](packages/core/README.md) | API плагинов, типы модели, реестр и автоопределение, сессия, архивы ZIP и «Папка игры», zlib, DDS/BC/TGA/PCX, выгрузка OBJ | — |
| [`@gmv/renderer`](packages/renderer/README.md) | WebGL2-рендерер, `ModelViewer`, камера | core |
| [`@gmv/codecs`](packages/codecs/README.md) | LZO, LZ4 | — |
| [`@gmv/collada`](packages/collada/README.md) | быстрый разбор `.dae` | core |
| [`@gmv/assimp`](packages/assimp/README.md) | мост assimp: glTF, FBX, OBJ, DAE и ещё ~20 форматов | core, assimpjs (опц.) |
| [`@gmv/all`](packages/all/README.md) | все движки (`allEngines`) и сборка `gmv.iife.js` для `<script>` | всё |
| [`@gmv/test-utils`](packages/test-utils/README.md) | помощники тестов (не публикуется) | — |

### Движки и игры

| Пакет | Игры (подпути) | Зависит от |
|---|---|---|
| [`@gmv/xray`](packages/xray/README.md) | `soc`, `cs`, `cop` — S.T.A.L.K.E.R.; `sdk` — выгрузка в X-Ray SDK 0.7 | core, codecs |
| [`@gmv/metro`](packages/metro/README.md) | `2033` — Metro 2033 | core |
| [`@gmv/vostok`](packages/vostok/README.md) | `survarium` | core |
| [`@gmv/gamebryo`](packages/gamebryo/README.md) | `fo3`, `fnv`, `skyrim`, `skyrimse` | core, codecs |
| [`@gmv/renderware`](packages/renderware/README.md) | `gta3`, `gtavc`, `gtasa` | core |
| [`@gmv/rage`](packages/rage/README.md) | `gta5` | core |
| [`@gmv/valve`](packages/valve/README.md) | `goldsrc`, `source`, `vtmb`, `source2` | core; assimp (опц.) |
| [`@gmv/idtech`](packages/idtech/README.md) | `quake`, `quake2`, `quake3`, `doom3`, `quake4` | core |
| [`@gmv/unreal`](packages/unreal/README.md) | `lineage2`, `ue123`, `ue45` | core |
| [`@gmv/cryengine`](packages/cryengine/README.md) | `farcry`, `cryengine3`, `dae` | core; assimp (опц.) |
| [`@gmv/dunia`](packages/dunia/README.md) | `farcry2` | core, codecs |
| [`@gmv/arma`](packages/arma/README.md) | `arma3`, `arma2` | core, codecs |
| [`@gmv/enfusion`](packages/enfusion/README.md) | `reforger` | core, codecs |
| [`@gmv/lithtech`](packages/lithtech/README.md) | `fear-online` | core |
| [`@gmv/ea`](packages/ea/README.md) | `nfs3` — NFS III / High Stakes, `nfsw` — NFS World | core |
| [`@gmv/spintires`](packages/spintires/README.md) | `snowrunner`, `mudrunner` | core |
| [`@gmv/beamng`](packages/beamng/README.md) | `drive` | core, collada |
| [`@gmv/hpl`](packages/hpl/README.md) | `penumbra`, `amnesia`, `amfp` | core, assimp |
| [`@gmv/cast`](packages/cast/README.md) | `cod` — Call of Duty через экспорт Cast | core |

```mermaid
graph LR
  core["@gmv/core"]
  codecs["@gmv/codecs"]
  collada["@gmv/collada"] --> core
  assimp["@gmv/assimp"] --> core
  renderer["@gmv/renderer"] --> core
  xray & gamebryo & arma & dunia & enfusion --> codecs
  xray & metro & vostok & gamebryo & renderware & rage & valve & idtech & unreal & cryengine & dunia & arma & enfusion & lithtech & ea & spintires & beamng & hpl & cast --> core
  beamng --> collada
  hpl --> assimp
  valve -. опц. .-> assimp
  cryengine -. опц. .-> assimp
  all["@gmv/all"] --> renderer
```

Движки друг от друга не зависят. Общий код (декодеры текстур, распаковщики, Collada, assimp) лежит в ядре или в отдельных служебных пакетах.

## Соглашения пакета движка

- Корень экспортирует `<id>Engine` — `EnginePlugin` со всеми форматами, архивами, кодеками и пресетами — и общие разборщики, полезные снаружи.
- Каждая игра — подпуть `./<игра>` (`src/games/<игра>.ts`). Он экспортирует `preset` (`GamePreset`), `engine` (`pickGames(<id>Engine, preset.id)`) и `default { preset, engine }`. Если у игры есть свой код (ключи архивов, особые форматы), подпуть экспортирует и его.
- Разборщики подгружаются в `load()` через `import()`: подключённый движок почти ничего не стоит, пока его файл не открыт.
- Английские тексты пресетов лежат в `src/i18n.ts` (`EnginePlugin.i18n.en`), русские — в самих плагинах.
- Игровые ресурсы и ключи в пакеты и тесты не включаются. Тесты строят синтетические файлы (`@gmv/test-utils`), а ключи (например, ключ архивов S.T.A.L.K.E.R.: Тень Чернобыля) ищутся в файлах игры пользователя.

## Структура репозитория

```
gmv/
  packages/
    core/  renderer/  codecs/  collada/  assimp/  all/  test-utils/
    xray/  metro/  vostok/  gamebryo/  renderware/  rage/  valve/  idtech/  unreal/
    cryengine/  dunia/  arma/  enfusion/  lithtech/  ea/  spintires/  beamng/  hpl/  cast/
  scripts/             build-package.mjs (один пакет), build-packages.mjs (все, по зависимостям)
  tools/               smoke, peek, render-ppm, экспорт X-Ray, ретаргетинг и проверки на файлах игр
  docs/ARCHITECTURE.md устройство: слои, API плагинов, сессия, рендерер, как добавить движок
  docs/SPLIT.md        как библиотека выделялась из ext-mv
  tsconfig.base.json   общие настройки TypeScript (customConditions: @gmv/source)
  vite.config.ts       Vite/vite-node: пакеты из исходников
  vitest.config.ts     тесты всех пакетов
```

Команды (Node.js ≥ 20.19):

```sh
npm install          # связывает пакеты workspaces: node_modules/@gmv/* -> packages/*
npm run typecheck
npm test             # Vitest по всем пакетам
npm run build        # каждый пакет отдельно, в порядке зависимостей: packages/*/dist
npm run check        # всё вместе
npm run smoke -- <папка игры или архивы> [--limit 30]
npm run peek -- <папка или архивы> --load <путь> --ppm out.ppm
```

### Разработка и сборка

- В `exports` каждого пакета первое условие — `@gmv/source` → `src/*.ts`. Его включают `tsconfig.base.json`, `vite.config.ts` и `vitest.config.ts`, поэтому при разработке и в тестах пакеты берутся прямо из исходников, без сборки. Приложение, подключающее пакеты из рабочей копии (как `ext-mv`), включает то же условие в своём Vite (`resolve.conditions: ['@gmv/source', ...]`) и `tsconfig` (`customConditions`).
- `npm run build` собирает каждый публикуемый пакет: ES-модули по файлам (Vite, `preserveModules`, другие `@gmv/*` — внешние) и `.d.ts` (tsc по `dist` соседей). Опубликованный пакет отдаёт только `dist`.
- Исходник пакета импортирует другой пакет только по имени. Тестам можно заглядывать в исходники соседа (`../../xray/src/ogf`): тесты не публикуются.

## Лицензия

MIT — [LICENSE](LICENSE).

## Версии

Все пакеты выпускаются вместе и с одной версией, начиная с `0.1.0`.

Выпуск (нужны права на организацию `gmv` в npm):

```sh
npm login
npm run release:dry   # сборка и пробная публикация: что попадёт в каждый пакет
npm run release       # типы, тесты, сборка и публикация всех пакетов по порядку зависимостей
```

`scripts/publish-packages.mjs` пропускает версии, которые уже есть в реестре, — после сбоя (например, истёк код 2FA) его можно запустить снова. Аргументы передаются в `npm publish`: `npm run release -- --otp=123456`. Новая версия: поднять `version` во всех `packages/*/package.json` и в зависимостях `^…` между ними. Пока версия `0.x`, минорная версия может ломать API. Пакеты движков объявляют `@gmv/core` зависимостью с `^`, поэтому у приложения остаётся одно ядро.

Как библиотека выделялась из `ext-mv` — [docs/SPLIT.md](docs/SPLIT.md).
