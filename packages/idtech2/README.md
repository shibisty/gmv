# @gmv/idtech2 — id Tech 2

id Tech 2: Quake (MDL со скином и палитрой `gfx/palette.lmp`) и Quake II (MD2, скины PCX), архивы PAK. Покадровая анимация вершин; общий код кадров (`@gmv/idtech2/frames`) берёт и Quake III ([`@gmv/idtech3`](../idtech3/README.md)).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/idtech2
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { idtech2Engine } from '@gmv/idtech2';

const session = new ViewerSession(createRegistry([idtech2Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import quake from '@gmv/idtech2/quake';

const session = new ViewerSession(createRegistry([quake.engine]), quake.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/idtech2/quake` | `quake` | Quake (id Tech 2) — MDL | 🟡 бета | — |
| `@gmv/idtech2/quake2` | `quake2` | Quake II — MD2 | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `idtech-mdl` | Quake MDL | `.mdl` | 🟡 бета |
| `idtech-md2` | Quake II MD2 | `.md2` | 🟡 бета |

## Архивы

- `pak` — Quake PAK (`.pak`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Карты BSP

## Лицензия

MIT
