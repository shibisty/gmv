# @gmv/eagl3 — EAGL 3 (EA): Need for Speed III / High Stakes

EAGL 3 (Electronic Arts): машины FCE (Need for Speed III: Hot Pursuit, High Stakes) и архивы BIGF (`.viv`, `.big`). Номер версии — по году: NFS World — [`@gmv/eagl4`](../eagl4/README.md).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/eagl3
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { eagl3Engine } from '@gmv/eagl3';

const session = new ViewerSession(createRegistry([eagl3Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import nfs3 from '@gmv/eagl3/nfs3';

const session = new ViewerSession(createRegistry([nfs3.engine]), nfs3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/eagl3/nfs3` | `nfs34` | Need for Speed III: Hot Pursuit / NFS: High Stakes — автомобили (FCE) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `eagl3-fce` | NFS FCE3/FCE4 | `.fce` | 🟡 бета |

## Архивы

- `bigf` — EA BIGF (VIV/BIG) (`.viv`, `.big`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Текстуры FSH
- Трассы NFS III / High Stakes

## Лицензия

MIT
