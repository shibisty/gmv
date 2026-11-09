# @gmvjs/spintires — Spintires / MudRunner

Spintires / MudRunner / SnowRunner: кэш мешей `CombineXMesh`, текстуры `.pct`, целые машины из `classes/trucks/*.xml` с колёсами и навесным.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/spintires
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { spintiresEngine } from '@gmvjs/spintires';

const session = new ViewerSession(createRegistry([spintiresEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import snowrunner from '@gmvjs/spintires/snowrunner';

const session = new ViewerSession(createRegistry([snowrunner.engine]), snowrunner.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmvjs/spintires/snowrunner` | `snowrunner` | SnowRunner / Expeditions | 🟡 бета | — |
| `@gmvjs/spintires/mudrunner` | `mudrunner` | MudRunner / Spintires | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `spintires-meshcache` | MudRunner / Spintires MeshCache (CombineXMesh) | `.xmesh` | 🟡 бета |
| `spintires-truck` | MudRunner: машина из classes/trucks/*.xml (кузов + колёса + навесное) | по пути `/(^|\/)classes\/trucks\/[^/]+\.xml$/` | 🟡 бета |

## Текстуры

- `pct` — `.pct`

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Зеркальные правые колёса
- Варианты навесного

## Лицензия

MIT
