# @gmv/hpl2 — HPL Engine 2

HPL Engine 2 (Frictional Games; Amnesia: The Dark Descent, A Machine for Pigs): модели Collada `.dae` через мост assimp и материалы `.mat`.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/hpl2 @gmv/assimp
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { hpl2Engine } from '@gmv/hpl2';

const session = new ViewerSession(createRegistry([hpl2Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import amfp from '@gmv/hpl2/amfp';

const session = new ViewerSession(createRegistry([amfp.engine]), amfp.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/hpl2/amnesia` | `amnesia` | Amnesia: The Dark Descent (HPL2) | 🟡 бета | — |
| `@gmv/hpl2/amfp` | `amfp` | Amnesia: A Machine for Pigs (HPL2) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `hpl2-dae` | HPL2 Collada (.dae) + .mat | `.dae` | 🟡 бета |

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/assimp` — `loadWithAssimp`

## Не сделано

- Двоичный `.msh`
- Карты

## Лицензия

MIT
