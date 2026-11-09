# @gmv/creation — Creation Engine (Bethesda)

Creation Engine (Bethesda; Skyrim LE / SE): NIF 20.2.0.7 (bsver 83 / 100) со скинингом и анимациями `.kf`, архивы BSA v104 / v105 (LZ4). Разбор NIF, KF и BSA — из [`@gmv/gamebryo`](../gamebryo/README.md).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/creation @gmv/gamebryo
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { creationEngine } from '@gmv/creation';

const session = new ViewerSession(createRegistry([creationEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import skyrim from '@gmv/creation/skyrim';

const session = new ViewerSession(createRegistry([skyrim.engine]), skyrim.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/creation/skyrim` | `skyrim` | The Elder Scrolls V: Skyrim (LE) | ✅ стабильно | — |
| `@gmv/creation/skyrimse` | `skyrimse` | The Elder Scrolls V: Skyrim Special Edition | ✅ стабильно | BSTriShape, BSA v105 (LZ4) |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `creation-nif` | Creation NIF (Skyrim LE/SE) | `.nif` + анимации `.kf` | ✅ стабильно |

## Архивы

- `creation-bsa` — Bethesda BSA (v104 Skyrim LE, v105 Skyrim SE) (`.bsa`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/gamebryo` — разбор NIF/KF/BSA (`@gmv/gamebryo/load`, `@gmv/gamebryo/bsa`)

## Не сделано

- Скинированные `BSTriShape` (Skyrim SE)
- Havok `.hkx`, FaceGen
- Fallout 4 / 76: NIF bsver 130+, архивы `.ba2`

## Лицензия

MIT
