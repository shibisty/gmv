# @gmv/unreal1 — Unreal Engine 1, через экспорт PSK

Unreal Engine 1 (Unreal, Unreal Tournament, Deus Ex…): пока мост — модели и анимации, выгруженные UModel / FModel в ActorX PSK/PSKX/PSA. Разбор PSK — из [`@gmv/unreal2`](../unreal2/README.md).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/unreal1 @gmv/unreal2
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { unreal1Engine } from '@gmv/unreal1';

const session = new ViewerSession(createRegistry([unreal1Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import ue1 from '@gmv/unreal1/ue1';

const session = new ViewerSession(createRegistry([ue1.engine]), ue1.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/unreal1/ue1` | `ue1` | Unreal Engine 1 (Unreal, Unreal Tournament, Deus Ex…) — экспорт PSK/PSA | 🔌 мост (через экспорт) | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `unreal1-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + анимации `.psa` | 🔌 мост (через экспорт) |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/unreal2` — разбор PSK/PSA

## Не сделано

- Нативные `.u`, `.utx`, `.unr`

## Лицензия

MIT
