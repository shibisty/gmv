# @gmv/torque3d — Torque3D (BeamNG)

Torque3D — движок BeamNG.drive: конфигурации `.pc` → слоты jbeam → flexbody из `.dae` с материалами и покраской.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/torque3d @gmv/collada
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { torque3dEngine } from '@gmv/torque3d';

const session = new ViewerSession(createRegistry([torque3dEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import beamng from '@gmv/torque3d/beamng';

const session = new ViewerSession(createRegistry([beamng.engine]), beamng.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/torque3d/beamng` | `beamng` | BeamNG.drive | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `torque3d-pc` | BeamNG: конфигурация машины (.pc) | `.pc` | 🟡 бета |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/collada` — разбор `.dae` (flexbody)

## Не сделано

- Другие игры на Torque3D (DTS/DIF)

## Лицензия

MIT
