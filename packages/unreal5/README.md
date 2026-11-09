# @gmv/unreal5 — Unreal Engine 5, через экспорт PSK

Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…): пока мост — модели и анимации, выгруженные UModel / FModel в ActorX PSK/PSKX/PSA. Разбор PSK — из [`@gmv/unreal2`](../unreal2/README.md).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/unreal5 @gmv/unreal2
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { unreal5Engine } from '@gmv/unreal5';

const session = new ViewerSession(createRegistry([unreal5Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import ue5 from '@gmv/unreal5/ue5';

const session = new ViewerSession(createRegistry([ue5.engine]), ue5.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/unreal5/ue5` | `ue5` | Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…) — экспорт PSK/PSA (FModel) | 🔌 мост (через экспорт) | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `unreal5-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + анимации `.psa` | 🔌 мост (через экспорт) |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/unreal2` — разбор PSK/PSA

## Не сделано

- Нативные `.pak`, IoStore `.utoc/.ucas`, `.uasset`

## Лицензия

MIT
