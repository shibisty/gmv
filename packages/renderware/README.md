# @gmv/renderware — RenderWare

RenderWare (GTA III / Vice City / San Andreas): модели DFF со скинингом (SA), словари текстур TXD, архивы IMG v1 (`.img` + `.dir`) и v2.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/renderware
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { renderwareEngine } from '@gmv/renderware';

const session = new ViewerSession(createRegistry([renderwareEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import gta3 from '@gmv/renderware/gta3';

const session = new ViewerSession(createRegistry([gta3.engine]), gta3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/renderware/gta3` | `gta3` | Grand Theft Auto III | 🟡 бета | — |
| `@gmv/renderware/gtavc` | `gtavc` | Grand Theft Auto: Vice City | 🟡 бета | — |
| `@gmv/renderware/gtasa` | `gtasa` | Grand Theft Auto: San Andreas | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `rw-dff` | RenderWare DFF | `.dff` | 🟡 бета |

## Архивы

- `img` — GTA IMG (v1 .img + .dir, v2 VER2) (`.img`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/renderware/` → `packages/renderware/src/` (5 файлов, ~20 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `gta3`, `gtavc`, `gtasa`) → `packages/renderware/src/i18n.ts` (поле `EnginePlugin.i18n`).

## Не сделано

- Анимации IFP
- Расстановка IPL/IDE/COL
- Консольные версии
