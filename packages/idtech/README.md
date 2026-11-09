# @gmv/idtech — id Tech 1–4

id Tech 1–4: MDL (Quake), MD2, MD3, MD5 с анимациями `.md5anim`, архивы PAK, материалы `.mtr` (Doom 3, Quake 4). PK3/PK4 открываются ZIP-архивом ядра.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/idtech
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { idtechEngine } from '@gmv/idtech';

const session = new ViewerSession(createRegistry([idtechEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import quake from '@gmv/idtech/quake';

const session = new ViewerSession(createRegistry([quake.engine]), quake.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/idtech/quake` | `quake` | Quake (id Tech 2) — MDL | 🟡 бета | —; палитра `gfx/palette.lmp` из pak0 |
| `@gmv/idtech/quake2` | `quake2` | Quake II — MD2 | 🟡 бета | — |
| `@gmv/idtech/quake3` | `quake3` | Quake III Arena — MD3 | 🟡 бета | — |
| `@gmv/idtech/doom3` | `doom3` | Doom 3 — MD5 (id Tech 4) | 🟡 бета | `mtr.ts`; материалы `.mtr` |
| `@gmv/idtech/quake4` | `quake4` | Quake 4 — MD5 (id Tech 4) | 🟡 бета | `mtr.ts`; материалы `.mtr` |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `idtech-mdl` | Quake MDL | `.mdl` | 🟡 бета |
| `idtech-md2` | Quake II MD2 | `.md2` | 🟡 бета |
| `idtech-md3` | Quake III MD3 | `.md3` | 🟡 бета |
| `idtech-md5` | Doom 3 MD5mesh | `.md5mesh` + анимации `.md5anim` | 🟡 бета |

## Архивы

- `pak` — Quake PAK (`.pak`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/idtech/` → `packages/idtech/src/` (4 файлов, ~24 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `quake`, `quake2`, `quake3`, `doom3`, `quake4`) → `packages/idtech/src/i18n.ts` (поле `EnginePlugin.i18n`).

## Не сделано

- Карты BSP
- Теги MD3 и сборка игрока
- Скрипты `.shader`
- MDC/MDS
