# @gmv/beamng — BeamNG (Torque3D)

BeamNG.drive: конфигурации `.pc` → слоты jbeam → flexbody из `.dae` с материалами и покраской.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/beamng @gmv/collada
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { beamngEngine } from '@gmv/beamng';

const session = new ViewerSession(createRegistry([beamngEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import drive from '@gmv/beamng/drive';

const session = new ViewerSession(createRegistry([drive.engine]), drive.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/beamng/drive` | `beamng` | BeamNG.drive | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `beamng-pc` | BeamNG: конфигурация машины (.pc) | `.pc` | 🟡 бета |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/collada` — разбор `.dae` (flexbody)

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/beamng/` → `packages/beamng/src/` (3 файлов, ~26 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `beamng`) → `packages/beamng/src/i18n.ts` (поле `EnginePlugin.i18n`).

`vehicle.ts` берёт `parseCollada` из `@gmv/collada` (сейчас — `../collada/collada`).

Тесты: `test/beamng.test.ts`.
