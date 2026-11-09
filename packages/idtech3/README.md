# @gmvjs/idtech3 — id Tech 3

id Tech 3: Quake III Arena — MD3 (покадровая анимация вершин), архивы pk3 (ZIP из ядра). Код кадров — из [`@gmvjs/idtech2`](../idtech2/README.md).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/idtech3 @gmvjs/idtech2
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { idtech3Engine } from '@gmvjs/idtech3';

const session = new ViewerSession(createRegistry([idtech3Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import quake3 from '@gmvjs/idtech3/quake3';

const session = new ViewerSession(createRegistry([quake3.engine]), quake3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/idtech3/quake3` | `quake3` | Quake III Arena — MD3 | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `idtech-md3` | Quake III MD3 | `.md3` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/idtech2` — покадровые модели (`@gmvjs/idtech2/frames`)

## Не сделано

- Теги MD3 и сборка игрока
- Скрипты `.shader`
- MDC/MDS
- Карты BSP

## Лицензия

MIT
