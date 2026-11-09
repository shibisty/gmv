# @gmv/idtech3 — id Tech 3

id Tech 3: Quake III Arena — MD3 (покадровая анимация вершин), архивы pk3 (ZIP из ядра). Код кадров — из [`@gmv/idtech2`](../idtech2/README.md).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/idtech3 @gmv/idtech2
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { idtech3Engine } from '@gmv/idtech3';

const session = new ViewerSession(createRegistry([idtech3Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import quake3 from '@gmv/idtech3/quake3';

const session = new ViewerSession(createRegistry([quake3.engine]), quake3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/idtech3/quake3` | `quake3` | Quake III Arena — MD3 | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `idtech-md3` | Quake III MD3 | `.md3` | 🟡 бета |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/idtech2` — покадровые модели (`@gmv/idtech2/frames`)

## Не сделано

- Теги MD3 и сборка игрока
- Скрипты `.shader`
- MDC/MDS
- Карты BSP

## Лицензия

MIT
