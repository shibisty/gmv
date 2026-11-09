# @gmv/gamebryo — Gamebryo (Bethesda)

Gamebryo / Creation (Bethesda): NIF 20.2.0.7 со скинингом, поиск `skeleton.nif`, анимации `.kf` (в том числе B-сплайны), архивы BSA v103–105 (zlib, LZ4).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/gamebryo @gmv/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { gamebryoEngine } from '@gmv/gamebryo';

const session = new ViewerSession(createRegistry([gamebryoEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import fo3 from '@gmv/gamebryo/fo3';

const session = new ViewerSession(createRegistry([fo3.engine]), fo3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/gamebryo/fo3` | `fo3` | Fallout 3 | ✅ стабильно | — |
| `@gmv/gamebryo/fnv` | `fnv` | Fallout: New Vegas | ✅ стабильно | — |
| `@gmv/gamebryo/skyrim` | `skyrim` | The Elder Scrolls V: Skyrim (LE) | ✅ стабильно | — |
| `@gmv/gamebryo/skyrimse` | `skyrimse` | The Elder Scrolls V: Skyrim Special Edition | ✅ стабильно | —; BSTriShape, BSA v105 (LZ4) |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `gamebryo-nif` | NetImmerse/Gamebryo NIF | `.nif` + анимации `.kf` | ✅ стабильно |

## Архивы

- `bsa` — Bethesda BSA (v103–105) (`.bsa`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/codecs` — LZ4

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/gamebryo/` → `packages/gamebryo/src/` (4 файлов, ~42 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `fo3`, `fnv`, `skyrim`, `skyrimse`) → `packages/gamebryo/src/i18n.ts` (поле `EnginePlugin.i18n`).

Тесты: `test/gamebryo.test.ts`.

## Не сделано

- Скинированные `BSTriShape` (Skyrim SE)
- Havok `.hkx`, FaceGen
- Oblivion/Morrowind, `.ba2` Fallout 4
