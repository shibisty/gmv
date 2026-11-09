# @gmv/valve — Valve GoldSrc / Source

Valve GoldSrc / Source и Troika Source (VTMB): GoldSrc MDL с анимациями; Source MDL v44–49 + VVD + VTX, VPK, VTF/VMT; VTMB — MDL v2531 со скелетами, анимациями, слоями и смешиванием последовательностей, текстуры `.tth/.ttz`, карты BSP v17 (лайтмапы с рельефом, дисплейсменты, 3D-небо, вода и стекло). Source 2 — мост через glTF (assimp).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/valve
```

Необязательно: `@gmv/assimp` — нужен только для подпутей, которые на него ссылаются (см. таблицу игр).

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { valveEngine } from '@gmv/valve';

const session = new ViewerSession(createRegistry([valveEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import goldsrc from '@gmv/valve/goldsrc';

const session = new ViewerSession(createRegistry([goldsrc.engine]), goldsrc.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/valve/goldsrc` | `goldsrc` | Half-Life 1 / Counter-Strike 1.6 (GoldSrc) | 🟡 бета | — |
| `@gmv/valve/source` | `source` | Source: HL2, CS:S, TF2, GMod, L4D, Portal, CS:GO… | 🟡 бета | `vpk.ts` |
| `@gmv/valve/vtmb` | `vtmb` | Vampire: The Masquerade – Bloodlines (Troika Source) | 🟡 бета | `vpkTroika.ts`, `tth.ts`, `vtmbanim.ts`, `bsp.ts`; BSP v17; раскладка v19–21 есть, но не проверена |
| `@gmv/valve/source2` | `source2` | Source 2: Dota 2, CS2, Half-Life: Alyx — через экспорт glTF | 🔌 мост (через экспорт) | —; нужен `@gmv/assimp` (формат `assimp`) |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `valve-mdl` | Valve MDL (GoldSrc v10, Source v44–49, VTMB v2531) | `.mdl` | 🟡 бета |
| `valve-bsp` | Source BSP (VTMB v17; v19–21 без проверки) | `.bsp` | 🟡 бета |

## Архивы

- `vpk` — Valve VPK v1/v2 (`.vpk`)
- `vpk-troika` — VPK Troika (Vampire: The Masquerade – Bloodlines, packNNN.vpk) (`.vpk`)

## Текстуры

- `vtf` — `.vtf`

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/assimp` (peer, необязательный) — формат `assimp` для мостовых пресетов

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/valve/` → `packages/valve/src/` (9 файлов, ~106 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `goldsrc`, `source`, `vtmb`, `source2`) → `packages/valve/src/i18n.ts` (поле `EnginePlugin.i18n`).

Тесты: `test/vtmb.test.ts`.

## Не сделано

- Скелеты и анимации Source v44–49
- Карты BSP игр эпохи HL2 (v19–21 не проверены), MDL v53+
- VTMB: лицевая мимика (кодировка смещений вершин не разгадана)
- Source 2: нативные `vmdl_c` / `vtex_c`
