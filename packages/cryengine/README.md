# @gmv/cryengine — CryEngine

CryEngine: Far Cry (CryEngine 1) — `.cgf`/`.cga` с иерархией, мультиматериалами, персонажами и анимациями `.cal/.caf`, уровни `.cry`; CryEngine 3/5 — статика `.cgf/.cga/.skin`; старые игры — мост через Cryengine Converter (Collada).

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/cryengine
```

Необязательно: `@gmv/assimp` — нужен только для подпутей, которые на него ссылаются (см. таблицу игр).

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { cryengineEngine } from '@gmv/cryengine';

const session = new ViewerSession(createRegistry([cryengineEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import farcry from '@gmv/cryengine/farcry';

const session = new ViewerSession(createRegistry([farcry.engine]), farcry.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/cryengine/farcry` | `farcry` | Far Cry (CryEngine 1) — .cgf, .cga, персонажи и анимации | 🟡 бета | `cry1.ts`, `fc1level.ts` |
| `@gmv/cryengine/cryengine3` | `cryengine` | CryEngine 3/5 (Crysis 2/3, Hunt, KCD…) — .cgf/.cga/.skin, статика | 🟡 бета | `cgf.ts`, `mtl.ts` |
| `@gmv/cryengine/dae` | `cryengine-dae` | CryEngine (Far Cry 1, Crysis, MWO, ArcheAge, Star Citizen…) — через Cryengine Converter (Collada) | 🔌 мост (через экспорт) | —; нужен `@gmv/assimp` |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `cry1-level` | Far Cry: уровень (.cry редактора + level.pak) | `.cry` | 🟡 бета |
| `cry-cgf` | CryEngine CGF/CGA/SKIN (CryTek — Far Cry, CrCh — CryEngine 3+) | `.cgf`, `.cga`, `.skin`, `.cgam`, `.skinm` + анимации `.caf` | 🟡 бета |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/assimp` (peer, необязательный) — формат `assimp` для мостовых пресетов

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/cryengine/` → `packages/cryengine/src/` (5 файлов, ~59 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `farcry`, `cryengine`, `cryengine-dae`) → `packages/cryengine/src/i18n.ts` (поле `EnginePlugin.i18n`).

Тесты: `test/cry1.test.ts`.

## Не сделано

- Far Cry: детальные текстуры и слои рельефа, лайтмапы, небо и туман, лицевая анимация, физика; Crysis 1
- CryEngine 3/5: скелеты `.chr`, анимации; Star Citizen
