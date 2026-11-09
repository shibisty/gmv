# @gmv/arma — Real Virtuality (Arma)

Real Virtuality (Arma 2/3): архивы PBO, модели P3D ODOL v28–75, текстуры PAA/PAC, rapified `config.bin`; солдаты, форма и оружие собираются из классов конфига.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/arma @gmv/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { armaEngine } from '@gmv/arma';

const session = new ViewerSession(createRegistry([armaEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import arma3 from '@gmv/arma/arma3';

const session = new ViewerSession(createRegistry([arma3.engine]), arma3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/arma/arma3` | `arma3` | Arma 3 | 🟡 бета | — |
| `@gmv/arma/arma2` | `arma2` | Arma 2 / Operation Arrowhead / DayZ Mod | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `arma-p3d` | Arma P3D (ODOL) | `.p3d` | 🟡 бета |
| `arma-class` | Arma: класс из config.bin (модель + камуфляж + снаряжение) | `.armacfg` | 🟡 бета |

## Архивы

- `pbo` — PBO (Arma, DayZ) (`.pbo`)

## Текстуры

- `paa` — `.paa`, `.pac`

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/codecs` — LZO

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/arma/` → `packages/arma/src/` (9 файлов, ~55 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `arma3`, `arma2`) → `packages/arma/src/i18n.ts` (поле `EnginePlugin.i18n`).

Тесты: `test/arma.test.ts`.

## Не сделано

- MLOD
- Анимации `.rtm`
