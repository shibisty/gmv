# @gmvjs/rage — RAGE (GTA V)

RAGE (GTA V, моды): `.ydr`, `.ydd`, `.yft`, словари `.ytd` (DXT, BC4/5, BC7), пешеходы из компонентов.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/rage
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { rageEngine } from '@gmvjs/rage';

const session = new ViewerSession(createRegistry([rageEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import gta5 from '@gmvjs/rage/gta5';

const session = new ViewerSession(createRegistry([gta5.engine]), gta5.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmvjs/rage/gta5` | `gta5` | GTA V (моды: ydr/ydd/yft/ytd) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `rage-ydr` | GTA V drawable (.ydr) | `.ydr` | 🟡 бета |
| `rage-ydd` | GTA V словарь drawable (.ydd: одежда, части персонажа) | `.ydd` | 🟡 бета |
| `rage-yft` | GTA V фрагмент (.yft: машины, персонажи) | `.yft` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Архивы RPF (AES; ключи — от пользователя)
- Машины из частей `.yft`
- GTA IV, RDR

## Лицензия

MIT
