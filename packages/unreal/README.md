# @gmv/unreal — Unreal Engine (экспорт ActorX)

Unreal Engine: пакеты UE2 нативно (Lineage II: `.usx`, `.utx`, `.ukx`, карты `.unr`, шифрование Lineage2Ver111/121) и экспорт ActorX PSK/PSKX/PSA из UModel/FModel для UE1–5.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/unreal
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { unrealEngine } from '@gmv/unreal';

const session = new ViewerSession(createRegistry([unrealEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import lineage2 from '@gmv/unreal/lineage2';

const session = new ViewerSession(createRegistry([lineage2.engine]), lineage2.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/unreal/lineage2` | `lineage2` | Lineage II (Unreal Engine 2) — статика, персонажи и монстры | 🟡 бета | `ue2archive.ts`, `ue2map.ts`, `ue2mesh.ts`, `ue2pkg.ts`, `ue2tex.ts`; пакеты UE2 и шифрование клиента |
| `@gmv/unreal/ue123` | `ue123` | Unreal Engine 1–3 (Unreal, UT, UT2004, Gears…) — экспорт PSK/PSA | 🔌 мост (через экспорт) | `psk.ts`; экспорт PSK/PSA |
| `@gmv/unreal/ue45` | `ue45` | Unreal Engine 4–5 — экспорт PSK/PSA (FModel/UModel) | 🔌 мост (через экспорт) | `psk.ts`; экспорт PSK/PSA (FModel/UModel) |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `ue2-staticmesh` | Unreal Engine 2: StaticMesh (из пакета .usx) | `.ue2sm` | 🟡 бета |
| `ue2-map` | Unreal Engine 2: карта (.unr — ландшафт и StaticMesh) | `.unr` | 🟡 бета |
| `ue2-skeletalmesh` | Unreal Engine 2: SkeletalMesh с анимациями (из пакета .ukx) | `.ue2skm` | 🟡 бета |
| `unreal-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + анимации `.psa` | 🔌 мост (через экспорт) |

## Архивы

- `ue2` — Пакеты Unreal Engine 2 (.usx, .utx, .ukx; Lineage II — с расшифровкой) (`.usx`, `.utx`, `.ukx`)

## Текстуры

- `ue2-texture` — `.utex`

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/unreal/` → `packages/unreal/src/` (7 файлов, ~80 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `lineage2`, `ue123`, `ue45`) → `packages/unreal/src/i18n.ts` (поле `EnginePlugin.i18n`).

Тесты: `test/ue2.test.ts`.

## Не сделано

- BSP карт Lineage II (зона неба), свет и эмиттеры
- RSA поздних хроник (`Ver41x`)
- Сборка тела персонажей игрока
- Нативные `.u`, `.upk`, `.pak`, IoStore
