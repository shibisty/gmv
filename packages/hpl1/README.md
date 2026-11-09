# @gmvjs/hpl1 — HPL Engine 1

HPL Engine 1 (Frictional Games; Penumbra: Overture, Black Plague, Requiem): модели Collada `.dae` через мост assimp.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/hpl1 @gmvjs/assimp
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { hpl1Engine } from '@gmvjs/hpl1';

const session = new ViewerSession(createRegistry([hpl1Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import penumbra from '@gmvjs/hpl1/penumbra';

const session = new ViewerSession(createRegistry([penumbra.engine]), penumbra.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/hpl1/penumbra` | `penumbra` | Penumbra: Overture / Black Plague / Requiem (HPL1) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `hpl1-dae` | HPL1 Collada (.dae) | `.dae` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/assimp` — `loadWithAssimp`

## Не сделано

- Карты

## Лицензия

MIT
