# @gmvjs/enfusion — Enfusion (Arma Reforger)

Enfusion (Arma Reforger): архивы `.pak`, модели `.xob`, материалы `.emat`, текстуры `.edds`, анимации `.anm`, сборные префабы `.et` (техника, персонажи, оружие), миры `.ent` с рельефом, дорогами, реками и ЛЭП.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/enfusion @gmvjs/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { enfusionEngine } from '@gmvjs/enfusion';

const session = new ViewerSession(createRegistry([enfusionEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import reforger from '@gmvjs/enfusion/reforger';

const session = new ViewerSession(createRegistry([reforger.engine]), reforger.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmvjs/enfusion/reforger` | `reforger` | Arma Reforger (Enfusion) | 🟡 бета | — |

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

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/codecs` — LZ4

## Не сделано

- Генераторы леса и стен, не сохранённые в `.ent`/`.wst`
- Объекты очень больших миров — на младших LOD

## Лицензия

MIT
