# @gmvjs/eagl4 — EAGL 4 (EA, Black Box): Need for Speed World

EAGL 4 (Electronic Arts, Black Box; Need for Speed World): машины `GEOMETRY.bin` с покраской, винилами и дисками, город `TRACKS/*.BUN`; распаковщики JDLZ и EA HUFF. NFS III / High Stakes — [`@gmvjs/fce`](../fce/README.md).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/eagl4
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { eagl4Engine } from '@gmvjs/eagl4';

const session = new ViewerSession(createRegistry([eagl4Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import nfsw from '@gmvjs/eagl4/nfsw';

const session = new ViewerSession(createRegistry([nfsw.engine]), nfsw.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/eagl4/nfsw` | `nfsworld` | Need for Speed: World (Black Box) — машины и город | 🟡 бета | контейнеры Black Box, JDLZ/EA HUFF |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `nfsw-car` | NFS World: машина (CARS/<машина>/GEOMETRY.bin) | `.bin` | 🟡 бета |
| `nfsw-track` | NFS World: трасса (TRACKS/L5RA.BUN — город целиком, STREAML5RA_<N>.BUN — секция) | `.bun` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- NFS Underground – Carbon (те же контейнеры Black Box)
- NFS World: штатные диски, свободная раскладка винила, текст номера

## Лицензия

MIT
