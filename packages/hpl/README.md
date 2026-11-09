# @gmv/hpl — HPL Engine

HPL Engine (Frictional Games): модели Collada `.dae` через мост assimp и материалы `.mat`.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/hpl @gmv/assimp
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { hplEngine } from '@gmv/hpl';

const session = new ViewerSession(createRegistry([hplEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import penumbra from '@gmv/hpl/penumbra';

const session = new ViewerSession(createRegistry([penumbra.engine]), penumbra.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/hpl/penumbra` | `penumbra` | Penumbra: Overture / Black Plague / Requiem (HPL1) | 🟡 бета | — |
| `@gmv/hpl/amnesia` | `amnesia` | Amnesia: The Dark Descent (HPL2) | 🟡 бета | — |
| `@gmv/hpl/amfp` | `amfp` | Amnesia: A Machine for Pigs (HPL2) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `hpl-dae` | HPL Collada (.dae) + .mat | `.dae` | 🟡 бета |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/assimp` — загрузка `.dae` через assimp

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/hpl/` → `packages/hpl/src/` (2 файлов, ~2 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `penumbra`, `amnesia`, `amfp`) → `packages/hpl/src/i18n.ts` (поле `EnginePlugin.i18n`).

`index.ts` берёт `loadWithAssimp` из `@gmv/assimp` (сейчас — прямой импорт `../assimp/runtime`).

## Не сделано

- Двоичный `.msh`
- Карты
