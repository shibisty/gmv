# @gmv/xray — X-Ray Engine

X-Ray Engine (S.T.A.L.K.E.R.): модели OGF v4 со скелетами и анимациями (встроенные и внешние `.omf`, части тела), архивы `.db`/`.xdb` (в том числе зашифрованные `gamedata.db*` Тени Чернобыля), скомпилированные уровни с травой из `level.details`, детали `.dm`, исходники SDK (`.object`, `.skl/.skls`, сцены `.level`) и выгрузка в X-Ray SDK 0.7.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/xray @gmv/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { xrayEngine } from '@gmv/xray';

const session = new ViewerSession(createRegistry([xrayEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import soc from '@gmv/xray/soc';

const session = new ViewerSession(createRegistry([soc.engine]), soc.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/xray/soc` | `stalker-soc` | S.T.A.L.K.E.R.: Тень Чернобыля | 🟡 бета | `soc-key.ts`; ключ таблиц файлов `gamedata.db*` ищется в `bin/XR_3DA.exe` пользователя — ключей в пакете нет |
| `@gmv/xray/cs` | `stalker-cs` | S.T.A.L.K.E.R.: Чистое небо | 🟡 бета | — |
| `@gmv/xray/cop` | `stalker-cop` | S.T.A.L.K.E.R.: Зов Припяти | 🟡 бета | — |
| `@gmv/xray/sdk` | — | выгрузка в X-Ray SDK 0.7 (`ExporterPlugin` `xray-sdk`): `.object`, `.level` + `scene_object.part`, DDS + `.thm`; используется и для карт Metro | — | `export.ts`, `write-object.ts`, `write-scene.ts` |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `xray-ogf` | X-Ray OGF | `.ogf` + анимации `.omf`, `.skl`, `.skls` | 🟡 бета |
| `xray-object` | X-Ray SDK .object | `.object` + анимации `.omf`, `.skl`, `.skls` | 🟡 бета |
| `xray-level` | X-Ray: скомпилированный уровень (level + level.geom) | по пути `/(^|\/)levels\/[^/]+\/level$/` | 🟡 бета |
| `xray-dm` | X-Ray: деталь (.dm — трава, кусты) | `.dm` | 🟡 бета |
| `xray-scene` | X-Ray SDK: уровень (.level + scene_object.part) | `.level` | 🟡 бета |

## Архивы

- `xray-db` — X-Ray .db / .xdb (Чистое небо, Зов Припяти) (`.db`, `.xdb`, `.db0`, `.xdb0`, `.db1`, `.xdb1`, `.db2`, `.xdb2`…)

## Выгрузка

- `xray-sdk` — S.T.A.L.K.E.R.: исходники X-Ray SDK 0.7 (подпуть `@gmv/xray/sdk`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/codecs` — LZO

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/xray/` → `packages/xray/src/` (15 файлов, ~165 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `stalker-soc`, `stalker-cs`, `stalker-cop`) → `packages/xray/src/i18n.ts` (поле `EnginePlugin.i18n`).

Переезжают из ядра (используются только этим движком):

- `src/core/codecs/lzhuf.ts` → `packages/xray/src/codecs/lzhuf.ts`
- `src/core/motions.ts` → `packages/xray/src/motions.ts`

Тесты: `test/xray.test.ts`, `test/xraydb.test.ts`, `test/xraysdk.test.ts`.

## Не сделано

- OGF старше v4 и двоичные `.level` старых SDK (нет образцов)
- SDK: проверка в LevelEditor, сопоставление материалов с шейдерами/gamemtl, запись OGF/OMF
