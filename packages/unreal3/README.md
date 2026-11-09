# @gmvjs/unreal3 — Unreal Engine 3, через экспорт PSK

Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…): пока мост — модели и анимации, выгруженные UModel / FModel в ActorX PSK/PSKX/PSA. Разбор PSK — из [`@gmvjs/unreal2`](../unreal2/README.md).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/unreal3 @gmvjs/unreal2
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { unreal3Engine } from '@gmvjs/unreal3';

const session = new ViewerSession(createRegistry([unreal3Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import ue3 from '@gmvjs/unreal3/ue3';

const session = new ViewerSession(createRegistry([ue3.engine]), ue3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/unreal3/ue3` | `ue3` | Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…) — экспорт PSK/PSA | 🔌 мост (через экспорт) | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `unreal3-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + анимации `.psa` | 🔌 мост (через экспорт) |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/unreal2` — разбор PSK/PSA

## Не сделано

- Нативные `.upk`, `.u`

## Лицензия

MIT
