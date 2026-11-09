# @gmvjs/4a — 4A Engine

4A Engine (Metro 2033): архивы `content.vfi` + `.vfs` (QuickLZ), уровни с объектами `level.bin` и запечённым светом, модели `.model/.mesh/.skeleton`, анимации `.motion`, текстуры `.512/.1024/.2048`, карты `_bump`.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/4a
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { fourAEngine } from '@gmvjs/4a';

const session = new ViewerSession(createRegistry([fourAEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import metro2033 from '@gmvjs/4a/metro2033';

const session = new ViewerSession(createRegistry([metro2033.engine]), metro2033.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/4a/metro2033` | `metro2033` | Metro 2033 (2010) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `4a-level` | 4A: уровень (maps/<уровень>/level + level.geom_pc) | по пути `/(^|\/)maps\/[^/]+\/level$/` | 🟡 бета |
| `4a-model` | 4A: модель (.model, .mesh + .skeleton) | `.model`, `.mesh` + анимации `.motion` | 🟡 бета |

## Архивы

- `4a-vfi` — 4A: индекс .vfi + данные .vfs (Metro 2033) (`.vfi`)

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Детальные текстуры
- Metro Redux, Last Light, Exodus (схемы известны)

## Лицензия

MIT
