# @gmvjs/renderware-v3 — RenderWare 3

RenderWare 3.x (GTA III / Vice City / San Andreas): модели DFF со скинингом (SA), словари текстур TXD, архивы IMG v1 (`.img` + `.dir`) и v2.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/renderware-v3
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { renderwareV3Engine } from '@gmvjs/renderware-v3';

const session = new ViewerSession(createRegistry([renderwareV3Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import gta3 from '@gmvjs/renderware-v3/gta3';

const session = new ViewerSession(createRegistry([gta3.engine]), gta3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmvjs/renderware-v3/gta3` | `gta3` | Grand Theft Auto III | 🟡 бета | — |
| `@gmvjs/renderware-v3/gtavc` | `gtavc` | Grand Theft Auto: Vice City | 🟡 бета | — |
| `@gmvjs/renderware-v3/gtasa` | `gtasa` | Grand Theft Auto: San Andreas | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `rw-dff` | RenderWare DFF | `.dff` | 🟡 бета |

## Архивы

- `img` — GTA IMG (v1 .img + .dir, v2 VER2) (`.img`)

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Анимации IFP
- Расстановка IPL/IDE/COL
- Консольные версии

## Лицензия

MIT
