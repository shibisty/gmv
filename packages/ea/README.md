# @gmv/ea — Electronic Arts (NFS3/HS, NFS World)

Electronic Arts: машины FCE (NFS III / High Stakes), архивы BIGF (`.viv`, `.big`); NFS World (Black Box) — машины `GEOMETRY.bin` с покраской, винилами и дисками и город `TRACKS/*.BUN`; распаковщики JDLZ и EA HUFF.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/ea
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { eaEngine } from '@gmv/ea';

const session = new ViewerSession(createRegistry([eaEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import nfs3 from '@gmv/ea/nfs3';

const session = new ViewerSession(createRegistry([nfs3.engine]), nfs3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/ea/nfs3` | `nfs34` | Need for Speed III: Hot Pursuit / NFS: High Stakes — автомобили (FCE) | 🟡 бета | `fce.ts`, `bigf.ts` |
| `@gmv/ea/nfsw` | `nfsworld` | Need for Speed: World (Black Box) — машины и город | 🟡 бета | `blackbox.ts`, `nfsgeom.ts`, `nfstrack.ts`, `nfscustom.ts`, `magic.ts`; контейнеры Black Box, JDLZ/EA HUFF |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `ea-fce` | NFS FCE3/FCE4 | `.fce` | 🟡 бета |
| `nfsw-car` | NFS World: машина (CARS/<машина>/GEOMETRY.bin) | `.bin` | 🟡 бета |
| `nfsw-track` | NFS World: трасса (TRACKS/L5RA.BUN — город целиком, STREAML5RA_<N>.BUN — секция) | `.bun` | 🟡 бета |

## Архивы

- `bigf` — EA BIGF (VIV/BIG) (`.viv`, `.big`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/ea/` → `packages/ea/src/` (8 файлов, ~109 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `nfs34`, `nfsworld`) → `packages/ea/src/i18n.ts` (поле `EnginePlugin.i18n`).

Переезжают из ядра (используются только этим движком):

- `src/core/codecs/jdlz.ts` → `packages/ea/src/codecs/jdlz.ts`
- `src/core/codecs/eahuff.ts` → `packages/ea/src/codecs/eahuff.ts`

Тесты: `test/blackbox.test.ts`, `test/nfstrack.test.ts`.

## Не сделано

- NFS Underground–Carbon (те же контейнеры Black Box)
- Текстуры FSH
- NFS World: штатные диски, свободная раскладка винила, текст номера
