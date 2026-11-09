# @gmvjs/goldsrc — GoldSrc (Valve)

GoldSrc (Valve; Half-Life 1, Counter-Strike 1.6): MDL v10 со скелетом и анимациями; текстуры внутри модели или во внешнем `*T.mdl`, группы последовательностей `*01.mdl…`.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/goldsrc
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { goldsrcEngine } from '@gmvjs/goldsrc';

const session = new ViewerSession(createRegistry([goldsrcEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import hl1 from '@gmvjs/goldsrc/hl1';

const session = new ViewerSession(createRegistry([hl1.engine]), hl1.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/goldsrc/hl1` | `goldsrc` | Half-Life 1 / Counter-Strike 1.6 (GoldSrc) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `goldsrc-mdl` | GoldSrc MDL (v10) | `.mdl` | 🟡 бета |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Карты BSP v30 и текстуры WAD

## Лицензия

MIT
