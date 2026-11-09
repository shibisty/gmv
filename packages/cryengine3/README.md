# @gmvjs/cryengine3 — CryEngine 3/5

CryEngine 3/5 (Crysis 2/3, Hunt: Showdown, Kingdom Come: Deliverance…): статика `.cgf/.cga/.skin` (CrCh) с материалами `.mtl`; остальное (Star Citizen `#ivo`, старые игры) — мост через Cryengine Converter (Collada, формат `assimp`).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/cryengine3 @gmvjs/cryengine1
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { cryengine3Engine } from '@gmvjs/cryengine3';

const session = new ViewerSession(createRegistry([cryengine3Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import cgf from '@gmvjs/cryengine3/cgf';

const session = new ViewerSession(createRegistry([cgf.engine]), cgf.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/cryengine3/cgf` | `cryengine` | CryEngine 3/5 (Crysis 2/3, Hunt, KCD…) — .cgf/.cga/.skin, статика | 🟡 бета | — |
| `@gmvjs/cryengine3/dae` | `cryengine-dae` | CryEngine (Far Cry 1, Crysis, MWO, ArcheAge, Star Citizen…) — через Cryengine Converter (Collada) | 🔌 мост (через экспорт) | формат `assimp` из `@gmvjs/assimp` |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `cry3-cgf` | CryEngine 3+ CGF/CGA/SKIN (CrCh) | `.cgf`, `.cga`, `.skin`, `.cgam`, `.skinm` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/cryengine1` — резолвер материалов `.mtl`
- `@gmvjs/assimp` (peer, необязательный) — формат `assimp` для `dae`

## Не сделано

- Скелеты `.chr`, анимации
- Нативный `#ivo` (Star Citizen)

## Лицензия

MIT
