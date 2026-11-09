# @gmvjs/vostok — Vostok Engine (Survarium)

Vostok Engine (Survarium): архивы `resources.NN.db` с обновлениями, модели `*.model`/`*.skinned_model`, материалы, скелеты и анимации `.b-spline`, сборные персонажи `.outfit`, уровни `.vlevel` с травой и объектами.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/vostok
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { vostokEngine } from '@gmvjs/vostok';

const session = new ViewerSession(createRegistry([vostokEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import survarium from '@gmvjs/vostok/survarium';

const session = new ViewerSession(createRegistry([survarium.engine]), survarium.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmvjs/vostok/survarium` | `survarium` | Survarium (2015) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `vostok-model` | Survarium: модель (папка *.model / *.skinned_model), комплект персонажа (*.outfit), уровень (*.vlevel) | `.model`, `.skinned_model`, `.outfit`, `.vlevel` | 🟡 бета |

## Архивы

- `vostok-db` — Survarium: архивы resources.NN.db (`.db`)

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Частицы и динамический свет (только метки), декали
- Нормали вершин из файла (упаковка не определена)

## Лицензия

MIT
