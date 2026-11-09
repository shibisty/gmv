# @gmvjs/idtech4 — id Tech 4

id Tech 4: Doom 3 и Quake 4 — MD5 (`.md5mesh` со скелетом, анимации `.md5anim` из папки модели), материалы `.mtr`, архивы pk4 (ZIP из ядра).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/idtech4
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { idtech4Engine } from '@gmvjs/idtech4';

const session = new ViewerSession(createRegistry([idtech4Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import doom3 from '@gmvjs/idtech4/doom3';

const session = new ViewerSession(createRegistry([doom3.engine]), doom3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/idtech4/doom3` | `doom3` | Doom 3 — MD5 (id Tech 4) | 🟡 бета | — |
| `@gmvjs/idtech4/quake4` | `quake4` | Quake 4 — MD5 (id Tech 4) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `idtech-md5` | Doom 3 MD5mesh | `.md5mesh` + анимации `.md5anim` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Карты `.proc`/`.map`

## Лицензия

MIT
