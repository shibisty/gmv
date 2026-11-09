# @gmvjs/iw — IW Engine (Call of Duty), через экспорт Cast

IW Engine (Call of Duty): пока мост — модели и анимации, выгруженные Greyhound / Wraith / Mako / Legion в формат Cast.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/iw
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { iwEngine } from '@gmvjs/iw';

const session = new ViewerSession(createRegistry([iwEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import cod from '@gmvjs/iw/cod';

const session = new ViewerSession(createRegistry([cod.engine]), cod.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/iw/cod` | `cod` | Call of Duty (CoD4 и новее, Black Ops, MW, Warzone…) — экспорт Cast | 🔌 мост (через экспорт) | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `cast` | Cast | `.cast` + анимации `.cast` | 🔌 мост (через экспорт) |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Нативные fastfile, старый `xmodel` (CoD1/CoD2, `.iwd`)

## Лицензия

MIT
