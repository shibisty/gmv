# @gmv/vostok — Vostok Engine (Survarium)

Vostok Engine (Survarium): архивы `resources.NN.db` с обновлениями, модели `*.model`/`*.skinned_model`, материалы, скелеты и анимации `.b-spline`, сборные персонажи `.outfit`, уровни `.vlevel` с травой и объектами.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/vostok
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { vostokEngine } from '@gmv/vostok';

const session = new ViewerSession(createRegistry([vostokEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import survarium from '@gmv/vostok/survarium';

const session = new ViewerSession(createRegistry([survarium.engine]), survarium.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/vostok/survarium` | `survarium` | Survarium (2015) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `vostok-model` | Survarium: модель (папка *.model / *.skinned_model), комплект персонажа (*.outfit), уровень (*.vlevel) | `.model`, `.skinned_model`, `.outfit`, `.vlevel` | 🟡 бета |

## Архивы

- `vostok-db` — Survarium: архивы resources.NN.db (`.db`)

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/vostok/` → `packages/vostok/src/` (5 файлов, ~54 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `survarium`) → `packages/vostok/src/i18n.ts` (поле `EnginePlugin.i18n`).

Тесты: `test/vostok.test.ts`.

## Не сделано

- Частицы и динамический свет (только метки), декали
- Нормали вершин из файла (упаковка не определена)
