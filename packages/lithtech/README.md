# @gmvjs/lithtech — LithTech Jupiter EX

LithTech Jupiter EX (F.E.A.R. Online): архивы LTAR `.arch01`, модели `.mdl` + `.mesh`, текстуры `.tex`, материалы из базы `Loki.gamedb`, анимации `.anim`, уровни `.wld`.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/lithtech
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { lithtechEngine } from '@gmvjs/lithtech';

const session = new ViewerSession(createRegistry([lithtechEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import fear_online from '@gmvjs/lithtech/fear-online';

const session = new ViewerSession(createRegistry([fear_online.engine]), fear_online.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Только для этой игры |
|---|---|---|---|---|
| `@gmvjs/lithtech/fear-online` | `fear-online` | F.E.A.R. Online (2014) | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `lithtech-mdl` | LithTech: модель (.mdl + .mesh, F.E.A.R. Online) | `.mdl`, `.mesh` + анимации `.mdl` | 🟡 бета |
| `lithtech-world` | LithTech: уровень (.wld + .wldclnt + .wldmsh, F.E.A.R. Online) | `.wld` | 🟡 бета |

## Архивы

- `lithtech-ltar` — LithTech: архив LTAR (.arch00, .arch01) (`.arch01`, `.arch00`)

## Текстуры

- `lithtech-tex` — `.tex`

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия

## Не сделано

- Подвижные объекты уровня (WorldModel)
- Свет, лайтмапы, BSP/физика `.wld`

## Лицензия

MIT
