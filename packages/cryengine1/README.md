# @gmvjs/cryengine1 — CryEngine 1

CryEngine 1 (Far Cry): `.cgf`/`.cga` «CryTek» с иерархией, мультиматериалами, персонажами и анимациями `.cal/.caf`, уровни `.cry` + `level.pak`, материалы `.mtl` (резолвер `resolveCryMtl` общий с [`@gmvjs/cryengine3`](../cryengine3/README.md)).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/cryengine1
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { cryengine1Engine } from '@gmvjs/cryengine1';

const session = new ViewerSession(createRegistry([cryengine1Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import farcry from '@gmvjs/cryengine1/farcry';

const session = new ViewerSession(createRegistry([farcry.engine]), farcry.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/cryengine1/farcry` | `farcry` | Far Cry (CryEngine 1) — .cgf, .cga, персонажи и анимации | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `cry1-level` | Far Cry: уровень (.cry редактора + level.pak) | `.cry` | 🟡 бета |
| `cry1-cgf` | CryEngine 1 CGF/CGA (CryTek — Far Cry) | `.cgf`, `.cga` + анимации `.caf` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Детальные текстуры и слои рельефа, лайтмапы, небо и туман, лицевая анимация, физика
- CryEngine 2 (Crysis 1)

## Лицензия

MIT
