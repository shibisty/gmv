# @gmvjs/hpl2 — HPL Engine 2

HPL Engine 2 (Frictional Games; Amnesia: The Dark Descent, A Machine for Pigs): модели Collada `.dae` через мост assimp и материалы `.mat`.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/hpl2 @gmvjs/assimp
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { hpl2Engine } from '@gmvjs/hpl2';

const session = new ViewerSession(createRegistry([hpl2Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import amfp from '@gmvjs/hpl2/amfp';

const session = new ViewerSession(createRegistry([amfp.engine]), amfp.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/hpl2/amnesia` | `amnesia` | Amnesia: The Dark Descent (HPL2) | 🟡 бета | — |
| `@gmvjs/hpl2/amfp` | `amfp` | Amnesia: A Machine for Pigs (HPL2) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `hpl2-dae` | HPL2 Collada (.dae) + .mat | `.dae` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/assimp` — `loadWithAssimp`

## Не сделано

- Двоичный `.msh`
- Карты

## Лицензия

MIT
