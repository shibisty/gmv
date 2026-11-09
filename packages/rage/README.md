# @gmv/rage — RAGE (GTA V)

RAGE (GTA V, моды): `.ydr`, `.ydd`, `.yft`, словари `.ytd` (DXT, BC4/5, BC7), пешеходы из компонентов.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/rage
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { rageEngine } from '@gmv/rage';

const session = new ViewerSession(createRegistry([rageEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import gta5 from '@gmv/rage/gta5';

const session = new ViewerSession(createRegistry([gta5.engine]), gta5.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/rage/gta5` | `gta5` | GTA V (моды: ydr/ydd/yft/ytd) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `rage-ydr` | GTA V drawable (.ydr) | `.ydr` | 🟡 бета |
| `rage-ydd` | GTA V словарь drawable (.ydd: одежда, части персонажа) | `.ydd` | 🟡 бета |
| `rage-yft` | GTA V фрагмент (.yft: машины, персонажи) | `.yft` | 🟡 бета |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/rage/` → `packages/rage/src/` (5 файлов, ~24 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `gta5`) → `packages/rage/src/i18n.ts` (поле `EnginePlugin.i18n`).

Декодер BC4/BC5 (`decodeBC45` из `texture.ts`) переезжает в ядро (`@gmv/core`, `images/bc45.ts`): им пользуется и Enfusion.

Тесты: `test/rage.test.ts`.

## Не сделано

- Архивы RPF (AES; ключи — от пользователя)
- Машины из частей `.yft`
- GTA IV, RDR
