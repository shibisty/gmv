# @gmvjs/creation1 — Creation Engine 1 (Bethesda)

Creation Engine 1 (Bethesda; Skyrim LE / SE): NIF 20.2.0.7 (bsver 83 / 100) со скинингом и анимациями `.kf`, архивы BSA v104 / v105 (LZ4). Разбор NIF, KF и BSA — из [`@gmvjs/gamebryo`](../gamebryo/README.md).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/creation1 @gmvjs/gamebryo
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { creation1Engine } from '@gmvjs/creation1';

const session = new ViewerSession(createRegistry([creation1Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import skyrim from '@gmvjs/creation1/skyrim';

const session = new ViewerSession(createRegistry([skyrim.engine]), skyrim.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/creation1/skyrim` | `skyrim` | The Elder Scrolls V: Skyrim (LE) | ✅ стабильно | — |
| `@gmvjs/creation1/skyrimse` | `skyrimse` | The Elder Scrolls V: Skyrim Special Edition | ✅ стабильно | BSTriShape, BSA v105 (LZ4) |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `creation-nif` | Creation NIF (Skyrim LE/SE) | `.nif` + анимации `.kf` | ✅ стабильно |

## Архивы

- `creation-bsa` — Bethesda BSA (v104 Skyrim LE, v105 Skyrim SE) (`.bsa`)

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/gamebryo` — разбор NIF/KF/BSA (`@gmvjs/gamebryo/load`, `@gmvjs/gamebryo/bsa`)

## Не сделано

- Скинированные `BSTriShape` (Skyrim SE)
- Havok `.hkx`, FaceGen
- Fallout 4 / 76: NIF bsver 130+, архивы `.ba2`
- Creation Engine 2 (Starfield)

## Лицензия

MIT
