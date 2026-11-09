# @gmvjs/source1 — Source 1 (Valve, Troika)

Source 1 (Valve) и Troika Source (VTMB): Source MDL v44–49 + VVD + VTX, VPK, VTF/VMT; VTMB — MDL v2531 со скелетами, анимациями, слоями и смешиванием последовательностей, текстуры `.tth/.ttz`, карты BSP v17 (лайтмапы с рельефом, дисплейсменты, 3D-небо, вода и стекло). GoldSrc — [`@gmvjs/goldsrc`](../goldsrc/README.md), Source 2 — [`@gmvjs/source2`](../source2/README.md).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/source1
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { source1Engine } from '@gmvjs/source1';

const session = new ViewerSession(createRegistry([source1Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import hl2 from '@gmvjs/source1/hl2';

const session = new ViewerSession(createRegistry([hl2.engine]), hl2.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/source1/hl2` | `source` | Source: HL2, CS:S, TF2, GMod, L4D, Portal, CS:GO… | 🟡 бета | `vpk.ts` |
| `@gmvjs/source1/vtmb` | `vtmb` | Vampire: The Masquerade – Bloodlines (Troika Source) | 🟡 бета | `vpkTroika.ts`, `tth.ts`, `vtmbanim.ts`, `bsp.ts`; BSP v17; раскладка v19–21 есть, но не проверена |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `source-mdl` | Source MDL (v44–49, VTMB v2531) | `.mdl` | 🟡 бета |
| `source-bsp` | Source BSP (VTMB v17; v19–21 без проверки) | `.bsp` | 🟡 бета |

## Архивы

- `vpk` — Valve VPK v1/v2 (`.vpk`)
- `vpk-troika` — VPK Troika (Vampire: The Masquerade – Bloodlines, packNNN.vpk) (`.vpk`)

## Текстуры

- `vtf` — `.vtf`

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Скелеты и анимации Source v44–49
- Карты BSP игр эпохи HL2 (v19–21 не проверены), MDL v53+
- VTMB: лицевая мимика (кодировка смещений вершин не разгадана)

## Лицензия

MIT
