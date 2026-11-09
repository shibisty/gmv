# @gmv/metro — 4A Engine (Metro)

4A Engine (Metro 2033): архивы `content.vfi` + `.vfs` (QuickLZ), уровни с объектами `level.bin` и запечённым светом, модели `.model/.mesh/.skeleton`, анимации `.motion`, текстуры `.512/.1024/.2048`, карты `_bump`.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/metro
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { metroEngine } from '@gmv/metro';

const session = new ViewerSession(createRegistry([metroEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import game from '@gmv/metro/2033';

const session = new ViewerSession(createRegistry([game.engine]), game.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/metro/2033` | `metro2033` | Metro 2033 (2010) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `metro-level` | 4A: уровень (maps/<уровень>/level + level.geom_pc) | по пути `/(^|\/)maps\/[^/]+\/level$/` | 🟡 бета |
| `metro-model` | 4A: модель (.model, .mesh + .skeleton) | `.model`, `.mesh` + анимации `.motion` | 🟡 бета |

## Архивы

- `metro-vfi` — 4A: индекс .vfi + данные .vfs (Metro 2033) (`.vfi`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/metro/` → `packages/metro/src/` (8 файлов, ~62 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `metro2033`) → `packages/metro/src/i18n.ts` (поле `EnginePlugin.i18n`).

Переезжают из ядра (используются только этим движком):

- `src/core/codecs/quicklz.ts` → `packages/metro/src/codecs/quicklz.ts`

Тесты: `test/metro.test.ts`.

## Не сделано

- Детальные текстуры
- Metro Redux, Last Light, Exodus (схемы известны)
