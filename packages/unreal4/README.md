# @gmv/unreal4 — Unreal Engine 4, через экспорт PSK

Unreal Engine 4 (PUBG, ARK, Borderlands 3…): пока мост — модели и анимации, выгруженные UModel / FModel в ActorX PSK/PSKX/PSA. Разбор PSK — из [`@gmv/unreal2`](../unreal2/README.md).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/unreal4 @gmv/unreal2
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { unreal4Engine } from '@gmv/unreal4';

const session = new ViewerSession(createRegistry([unreal4Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import ue4 from '@gmv/unreal4/ue4';

const session = new ViewerSession(createRegistry([ue4.engine]), ue4.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/unreal4/ue4` | `ue4` | Unreal Engine 4 (PUBG, ARK, Borderlands 3…) — экспорт PSK/PSA (FModel/UModel) | 🔌 мост (через экспорт) | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `unreal4-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + анимации `.psa` | 🔌 мост (через экспорт) |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/unreal2` — разбор PSK/PSA

## Не сделано

- Нативные `.pak`, `.uasset`

## Лицензия

MIT
