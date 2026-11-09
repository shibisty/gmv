# @gmv/dunia — Dunia Engine (Far Cry 2)

Dunia Engine (Far Cry 2): архивы `.fat/.dat` (FAT2 v5, LZO), модели `.xbg`, текстуры `.xbt`, анимации `.mab` с корневым движением, наборы персонажей, уровни `.fc2level`.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/dunia @gmv/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { duniaEngine } from '@gmv/dunia';

const session = new ViewerSession(createRegistry([duniaEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import farcry2 from '@gmv/dunia/farcry2';

const session = new ViewerSession(createRegistry([farcry2.engine]), farcry2.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmv/dunia/farcry2` | `farcry2` | Far Cry 2 (2008) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `dunia-xbg` | Far Cry 2: модель .xbg | `.xbg` + анимации `.mab` | 🟡 бета |
| `dunia-level` | Far Cry 2: уровень (worlds/<мир>/maps/*.fc2level — карта 1×1 км с объектами; <мир>.fc2level — весь мир) | `.fc2level` | 🟡 бета |

## Архивы

- `dunia-fat` — Far Cry 2: архивы .fat + .dat (`.fat`)

## Текстуры

- `xbt` — `.xbt`

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/codecs` — LZO

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

Исходники: `src/engines/dunia/` → `packages/dunia/src/` (9 файлов, ~125 КБ). Подпути — новые файлы `src/games/<игра>.ts`.

Английские тексты пресетов и движка — из `src/i18n/en.ts` (ключи `farcry2`) → `packages/dunia/src/i18n.ts` (поле `EnginePlugin.i18n`).

Тесты: `test/dunia.test.ts`.

## Не сделано

- Лицевая анимация
- Havok
- Точные деревья RealTree, небо, смешивание слоёв рельефа
