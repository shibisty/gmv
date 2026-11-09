# @gmv/enfusion — Enfusion (Arma Reforger)

Enfusion (Arma Reforger): архивы `.pak`, модели `.xob`, материалы `.emat`, текстуры `.edds`, анимации `.anm`, сборные префабы `.et` (техника, персонажи, оружие), миры `.ent` с рельефом, дорогами, реками и ЛЭП.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/enfusion @gmv/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { enfusionEngine } from '@gmv/enfusion';

const session = new ViewerSession(createRegistry([enfusionEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import reforger from '@gmv/enfusion/reforger';

const session = new ViewerSession(createRegistry([reforger.engine]), reforger.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/enfusion/reforger` | `reforger` | Arma Reforger (Enfusion) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `enfusion-xob` | Enfusion XOB (Arma Reforger) | `.xob` | 🟡 бета |
| `enfusion-world` | Enfusion: мир .ent (ландшафт и объекты) | `.ent` | 🟡 бета |
| `enfusion-et` | Enfusion: префаб .et (техника, персонажи, оружие в сборе) | `.et` | 🟡 бета |

## Архивы

- `enfusion-pak` — Enfusion PAK (Arma Reforger) (`.pak`)

## Текстуры

- `edds` — `.edds`

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/codecs` — LZ4

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/enfusion/` → `packages/enfusion/src/` (10 файлов, ~148 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `reforger`) → `packages/enfusion/src/i18n.ts` (поле `EnginePlugin.i18n`).

`edds.ts` берёт `decodeBC45` из ядра (`@gmv/core`), а не из пакета RAGE, как сейчас.

Тесты: `test/enfusion.test.ts`.

## Не сделано

- Генераторы леса и стен, не сохранённые в `.ent`/`.wst`
- Объекты очень больших миров — на младших LOD
