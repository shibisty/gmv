# @gmvjs/xray-v1 — X-Ray Engine 1.x

X-Ray Engine 1.x (S.T.A.L.K.E.R.: 1.0 — Тень Чернобыля, 1.5 — Чистое небо, 1.6 — Зов Припяти; версии разборщик различает сам): модели OGF v4 со скелетами и анимациями (встроенные и внешние `.omf`, части тела), архивы `.db`/`.xdb` (в том числе зашифрованные `gamedata.db*` Тени Чернобыля), скомпилированные уровни с травой из `level.details`, детали `.dm`, исходники SDK (`.object`, `.skl/.skls`, сцены `.level`) и выгрузка в X-Ray SDK 0.7.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/xray-v1 @gmvjs/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { xrayV1Engine } from '@gmvjs/xray-v1';

const session = new ViewerSession(createRegistry([xrayV1Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import soc from '@gmvjs/xray-v1/soc';

const session = new ViewerSession(createRegistry([soc.engine]), soc.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmvjs/xray-v1/soc` | `stalker-soc` | S.T.A.L.K.E.R.: Тень Чернобыля | 🟡 бета | `soc-key.ts`; ключ таблиц файлов `gamedata.db*` ищется в `bin/XR_3DA.exe` пользователя — ключей в пакете нет |
| `@gmvjs/xray-v1/cs` | `stalker-cs` | S.T.A.L.K.E.R.: Чистое небо | 🟡 бета | — |
| `@gmvjs/xray-v1/cop` | `stalker-cop` | S.T.A.L.K.E.R.: Зов Припяти | 🟡 бета | — |
| `@gmvjs/xray-v1/sdk` | — | выгрузка в X-Ray SDK 0.7 (`ExporterPlugin` `xray-sdk`): `.object`, `.level` + `scene_object.part`, DDS + `.thm`; используется и для карт Metro | — | `export.ts`, `write-object.ts`, `write-scene.ts` |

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

- `xray-sdk` — S.T.A.L.K.E.R.: исходники X-Ray SDK 0.7 (подпуть `@gmvjs/xray-v1/sdk`)

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/codecs` — LZO

## Не сделано

- OGF старше v4 и двоичные `.level` старых SDK (нет образцов)
- SDK: проверка в LevelEditor, сопоставление материалов с шейдерами/gamemtl, запись OGF/OMF

## Лицензия

MIT
