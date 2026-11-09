# @gmvjs/fce — FCE (EA): Need for Speed III / High Stakes

Машины FCE (Electronic Arts; Need for Speed III: Hot Pursuit, High Stakes) и архивы BIGF (`.viv`, `.big`). У движка этих игр (до EAGL) нет публичного имени, поэтому пакет назван по формату. NFS World — [`@gmvjs/eagl4`](../eagl4/README.md).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/fce
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { fceEngine } from '@gmvjs/fce';

const session = new ViewerSession(createRegistry([fceEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import nfs3 from '@gmvjs/fce/nfs3';

const session = new ViewerSession(createRegistry([nfs3.engine]), nfs3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/fce/nfs3` | `nfs34` | Need for Speed III: Hot Pursuit / NFS: High Stakes — автомобили (FCE) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `fce` | NFS FCE3/FCE4 | `.fce` | 🟡 бета |

## Архивы

- `bigf` — EA BIGF (VIV/BIG) (`.viv`, `.big`)

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Текстуры FSH
- Трассы NFS III / High Stakes

## Лицензия

MIT
