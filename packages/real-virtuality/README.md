# @gmv/real-virtuality — Real Virtuality (Arma)

Real Virtuality (Bohemia Interactive; Arma 2/3, DayZ Mod): архивы PBO, модели P3D ODOL v28–75, текстуры PAA/PAC, rapified `config.bin`; солдаты, форма и оружие собираются из классов конфига.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/real-virtuality @gmv/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { realVirtualityEngine } from '@gmv/real-virtuality';

const session = new ViewerSession(createRegistry([realVirtualityEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import arma2 from '@gmv/real-virtuality/arma2';

const session = new ViewerSession(createRegistry([arma2.engine]), arma2.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/real-virtuality/arma3` | `arma3` | Arma 3 | 🟡 бета | — |
| `@gmv/real-virtuality/arma2` | `arma2` | Arma 2 / Operation Arrowhead / DayZ Mod | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `rv-p3d` | Arma P3D (ODOL) | `.p3d` | 🟡 бета |
| `rv-class` | Arma: класс из config.bin (модель + камуфляж + снаряжение) | `.armacfg` | 🟡 бета |

## Архивы

- `pbo` — PBO (Arma, DayZ) (`.pbo`)

## Текстуры

- `paa` — `.paa`, `.pac`

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/codecs` — LZO

## Не сделано

- MLOD
- Анимации `.rtm`

## Лицензия

MIT
