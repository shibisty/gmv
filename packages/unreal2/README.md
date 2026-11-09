# @gmvjs/unreal2 — Unreal Engine 2

Unreal Engine 2: нативно — пакеты Lineage II (`.usx`, `.utx`, `.ukx`, карты `.unr`, шифрование Lineage2Ver111/121); версии пакетов 61–140, проверено только на Lineage II. Любые игры UE2 — через экспорт ActorX PSK/PSKX/PSA. Мост PSK (`pskFormat`, `@gmvjs/unreal2/psk`) берут и пакеты `@gmvjs/unreal1`, `unreal3`, `unreal4`, `unreal5`.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/unreal2
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { unreal2Engine } from '@gmvjs/unreal2';

const session = new ViewerSession(createRegistry([unreal2Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import lineage2 from '@gmvjs/unreal2/lineage2';

const session = new ViewerSession(createRegistry([lineage2.engine]), lineage2.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/unreal2/lineage2` | `lineage2` | Lineage II (Unreal Engine 2) — статика, персонажи и монстры | 🟡 бета | — |
| `@gmvjs/unreal2/ue2` | `ue2` | Unreal Engine 2 (UT2004, Splinter Cell, Postal 2…) — экспорт PSK/PSA | 🔌 мост (через экспорт) | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `ue2-staticmesh` | Unreal Engine 2: StaticMesh (из пакета .usx) | `.ue2sm` | 🟡 бета |
| `ue2-map` | Unreal Engine 2: карта (.unr — ландшафт и StaticMesh) | `.unr` | 🟡 бета |
| `ue2-skeletalmesh` | Unreal Engine 2: SkeletalMesh с анимациями (из пакета .ukx) | `.ue2skm` | 🟡 бета |
| `unreal2-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + анимации `.psa` | 🔌 мост (через экспорт) |

## Архивы

- `ue2` — Пакеты Unreal Engine 2 (.usx, .utx, .ukx; Lineage II — с расшифровкой) (`.usx`, `.utx`, `.ukx`)

## Текстуры

- `ue2-texture` — `.utex`

## Для других пакетов

- `pskFormat(engineId)` — формат ActorX PSK/PSKX (+ PSA) с id `<движок>-psk`; `pskUi` — интерфейс пресета-моста.
- `@gmvjs/unreal2/psk` — `loadPsk(buf)`.

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- BSP карт Lineage II (зона неба), свет и эмиттеры
- RSA поздних хроник (`Ver41x`)
- Сборка тела персонажей игрока
- Другие игры UE2 нативно (UT2004, Splinter Cell)

## Лицензия

MIT
