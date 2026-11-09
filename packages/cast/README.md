# @gmv/cast — Cast (Call of Duty и др., через экспорт)

Формат Cast (модели и анимации, экспортированные Greyhound/Saluki из Call of Duty и других игр).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/cast
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { castEngine } from '@gmv/cast';

const session = new ViewerSession(createRegistry([castEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import cod from '@gmv/cast/cod';

const session = new ViewerSession(createRegistry([cod.engine]), cod.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/cast/cod` | `cod` | Call of Duty (CoD4 и новее, Black Ops, MW, Warzone…) — экспорт Cast | 🔌 мост (через экспорт) | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `cast` | Cast | `.cast` + анимации `.cast` | 🔌 мост (через экспорт) |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/cast/` → `packages/cast/src/` (2 файлов, ~12 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `cod`) → `packages/cast/src/i18n.ts` (поле `EnginePlugin.i18n`).

## Не сделано

- Нативные fastfile, старый `xmodel`
