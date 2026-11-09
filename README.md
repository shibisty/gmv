# gmv — Game Model Viewer

Библиотека чтения игровых моделей, карт, текстур и анимаций на TypeScript: небольшое ядро и по пакету на каждый игровой движок. Работает в браузере, в Web Worker и в Node ≥ 20. К ней прилагается WebGL2-рендерер. На этой библиотеке построено браузерное расширение Game Model Viewer (Chrome / Firefox) — отдельный репозиторий `ext-mv`.

Пакеты публикуются в scope `@gmv`:

- `@gmv/core` — ядро;
- `@gmv/<движок>` — движок со всеми его играми;
- `@gmv/<движок>/<игра>` — подпуть пакета движка: одна игра (пресет и движок, ограниченный этой игрой). Например, `@gmv/xray-v1/cop`, `@gmv/source1/vtmb`.

Пакет называется по движку, а не по издателю или серии: `@gmv/4a` (Metro), `@gmv/goldsrc` и `@gmv/source1` (Valve), `@gmv/creation1` (Skyrim). Версия входит в имя, если она есть у движка:

- номер — часть имени движка: пишется слитно — `@gmv/unreal2`, `@gmv/idtech3`, `@gmv/cryengine1`, `@gmv/source2`, `@gmv/hpl2`, `@gmv/real-virtuality4`, `@gmv/creation1`, `@gmv/dunia1`, `@gmv/eagl4`;
- номер — версия продукта, а не часть имени: через `-v` — `@gmv/xray-v1` (X-Ray 1.0–1.6), `@gmv/renderware-v3` (RenderWare 3.x);
- у движка нет публичных номеров версий — без номера: `@gmv/4a`, `@gmv/vostok`, `@gmv/rage`, `@gmv/enfusion`, `@gmv/goldsrc`, `@gmv/spintires`, `@gmv/lithtech`, `@gmv/gamebryo`, `@gmv/iw`;
- у движка нет имени — пакет по формату: `@gmv/fce` (NFS III / High Stakes).

Мосты через экспорт (Cast, PSK, glTF, Collada) живут в пакете своего движка: `@gmv/iw/cod`, `@gmv/unreal4/ue4`, `@gmv/source2/gltf`, `@gmv/cryengine3/dae`. Новая версия движка, которой нужен код старой, зависит от неё: `@gmv/creation1` → `@gmv/gamebryo`, `@gmv/idtech3` → `@gmv/idtech2`, `@gmv/cryengine3` → `@gmv/cryengine1`, `@gmv/real-virtuality4` → `@gmv/real-virtuality3`, `@gmv/unreal1/3/4/5` → `@gmv/unreal2` (разбор PSK).

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { ModelViewer } from '@gmv/renderer';
import cop from '@gmv/xray-v1/cop';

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
| [`@gmv/xray-v1`](packages/xray-v1/README.md) | `soc`, `cs`, `cop` — S.T.A.L.K.E.R. (X-Ray 1.0 / 1.5 / 1.6); `sdk` — выгрузка в X-Ray SDK 0.7 | core, codecs |
| [`@gmv/4a`](packages/4a/README.md) | `metro2033` — Metro 2033 | core |
| [`@gmv/vostok`](packages/vostok/README.md) | `survarium` | core |
| [`@gmv/gamebryo`](packages/gamebryo/README.md) | `fo3`, `fnv` — Fallout 3 / New Vegas | core, codecs |
| [`@gmv/creation1`](packages/creation1/README.md) | `skyrim`, `skyrimse` | core, gamebryo |
| [`@gmv/renderware-v3`](packages/renderware-v3/README.md) | `gta3`, `gtavc`, `gtasa` | core |
| [`@gmv/rage`](packages/rage/README.md) | `gta5` | core |
| [`@gmv/goldsrc`](packages/goldsrc/README.md) | `hl1` — Half-Life 1 / CS 1.6 | core |
| [`@gmv/source1`](packages/source1/README.md) | `hl2` — HL2, CS:S, TF2, GMod…; `vtmb` — Vampire: The Masquerade – Bloodlines | core |
| [`@gmv/source2`](packages/source2/README.md) | `gltf` — Dota 2, CS2, HL: Alyx через экспорт glTF | core, assimp |
| [`@gmv/idtech2`](packages/idtech2/README.md) | `quake`, `quake2` | core |
| [`@gmv/idtech3`](packages/idtech3/README.md) | `quake3` | core, idtech2 |
| [`@gmv/idtech4`](packages/idtech4/README.md) | `doom3`, `quake4` | core |
| [`@gmv/unreal1`](packages/unreal1/README.md) | `ue1` — через экспорт PSK | core, unreal2 |
| [`@gmv/unreal2`](packages/unreal2/README.md) | `lineage2` — нативно; `ue2` — через экспорт PSK | core |
| [`@gmv/unreal3`](packages/unreal3/README.md) | `ue3` — через экспорт PSK | core, unreal2 |
| [`@gmv/unreal4`](packages/unreal4/README.md) | `ue4` — через экспорт PSK | core, unreal2 |
| [`@gmv/unreal5`](packages/unreal5/README.md) | `ue5` — через экспорт PSK | core, unreal2 |
| [`@gmv/cryengine1`](packages/cryengine1/README.md) | `farcry` | core |
| [`@gmv/cryengine3`](packages/cryengine3/README.md) | `cgf` — Crysis 2/3, Hunt, KCD…; `dae` — через Cryengine Converter | core, cryengine1; assimp (опц.) |
| [`@gmv/dunia1`](packages/dunia1/README.md) | `farcry2` | core, codecs |
| [`@gmv/real-virtuality3`](packages/real-virtuality3/README.md) | `arma2` | core, codecs |
| [`@gmv/real-virtuality4`](packages/real-virtuality4/README.md) | `arma3` | core, real-virtuality3 |
| [`@gmv/enfusion`](packages/enfusion/README.md) | `reforger` | core, codecs |
| [`@gmv/lithtech`](packages/lithtech/README.md) | `fear-online` | core |
| [`@gmv/fce`](packages/fce/README.md) | `nfs3` — NFS III / High Stakes | core |
| [`@gmv/eagl4`](packages/eagl4/README.md) | `nfsw` — NFS World | core |
| [`@gmv/spintires`](packages/spintires/README.md) | `snowrunner`, `mudrunner` | core |
| [`@gmv/torque3d`](packages/torque3d/README.md) | `beamng` — BeamNG.drive | core, collada |
| [`@gmv/hpl1`](packages/hpl1/README.md) | `penumbra` | core, assimp |
| [`@gmv/hpl2`](packages/hpl2/README.md) | `amnesia`, `amfp` | core, assimp |
| [`@gmv/iw`](packages/iw/README.md) | `cod` — Call of Duty через экспорт Cast | core |

```mermaid
graph LR
  core["@gmv/core"]
  codecs["@gmv/codecs"]
  collada["@gmv/collada"] --> core
  assimp["@gmv/assimp"] --> core
  renderer["@gmv/renderer"] --> core
  xray["xray-v1"] & gamebryo & rv3["real-virtuality3"] & dunia1 & enfusion --> codecs
  creation1 --> gamebryo
  idtech3 --> idtech2
  cryengine3 --> cryengine1
  rv4["real-virtuality4"] --> rv3
  unreal1 & unreal3 & unreal4 & unreal5 --> unreal2
  torque3d --> collada
  hpl1 & hpl2 & source2 --> assimp
  cryengine3 -. опц. .-> assimp
  all["@gmv/all"] --> renderer
```

Все пакеты движков зависят от `@gmv/core` (на схеме не показано).

Разные движки друг от друга не зависят; зависят только версии одного семейства (см. выше). Общий код (декодеры текстур, распаковщики, Collada, assimp) лежит в ядре или в отдельных служебных пакетах.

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
    xray-v1/  4a/  vostok/  gamebryo/  creation1/  renderware-v3/  rage/  goldsrc/  source1/  source2/
    idtech2/  idtech3/  idtech4/  unreal1/ … unreal5/  cryengine1/  cryengine3/  dunia1/
    real-virtuality3/  real-virtuality4/  enfusion/  lithtech/  fce/  eagl4/  spintires/  torque3d/
    hpl1/  hpl2/  iw/
  scripts/             build-package.mjs (один пакет), build-packages.mjs (все, по зависимостям)
  tools/               smoke, peek, render-ppm, экспорт X-Ray, ретаргетинг и проверки на файлах игр
  docs/ARCHITECTURE.md устройство: слои, API плагинов, сессия, рендерер, как добавить движок
  docs/SPLIT.md        как библиотека выделялась из ext-mv
  tsconfig.base.json   общие настройки TypeScript (customConditions: gmv-source)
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

- В `exports` каждого пакета первое условие — `gmv-source` → `src/*.ts`. Его включают `tsconfig.base.json`, `vite.config.ts` и `vitest.config.ts`, поэтому при разработке и в тестах пакеты берутся прямо из исходников, без сборки. Приложение, подключающее пакеты из рабочей копии (как `ext-mv`), включает то же условие в своём Vite (`resolve.conditions: ['gmv-source', ...]`) и `tsconfig` (`customConditions`).
- `npm run build` собирает каждый публикуемый пакет: ES-модули по файлам (Vite, `preserveModules`, другие `@gmv/*` — внешние) и `.d.ts` (tsc по `dist` соседей). Опубликованный пакет отдаёт только `dist`.
- Исходник пакета импортирует другой пакет только по имени. Тестам можно заглядывать в исходники соседа (`../../xray-v1/src/ogf`): тесты не публикуются.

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
