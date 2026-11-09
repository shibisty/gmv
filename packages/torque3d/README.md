# @gmvjs/torque3d — Torque3D (BeamNG)

Torque3D — движок BeamNG.drive: конфигурации `.pc` → слоты jbeam → flexbody из `.dae` с материалами и покраской.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/torque3d @gmvjs/collada
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { torque3dEngine } from '@gmvjs/torque3d';

const session = new ViewerSession(createRegistry([torque3dEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import beamng from '@gmvjs/torque3d/beamng';

const session = new ViewerSession(createRegistry([beamng.engine]), beamng.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/torque3d/beamng` | `beamng` | BeamNG.drive | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `torque3d-pc` | BeamNG: конфигурация машины (.pc) | `.pc` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/collada` — разбор `.dae` (flexbody)

## Не сделано

- Другие игры на Torque3D (DTS/DIF)

## Лицензия

MIT
