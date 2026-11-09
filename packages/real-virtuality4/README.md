# @gmvjs/real-virtuality4 — Real Virtuality 4 (Arma 3)

Real Virtuality 4 (Bohemia Interactive; Arma 3): архивы PBO, модели P3D ODOL v68+, текстуры PAA/PAC, rapified `config.bin`; солдаты, форма и оружие из классов конфига. Разборщики — из [`@gmvjs/real-virtuality3`](../real-virtuality3/README.md).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/real-virtuality4 @gmvjs/real-virtuality3
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { realVirtuality4Engine } from '@gmvjs/real-virtuality4';

const session = new ViewerSession(createRegistry([realVirtuality4Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import arma3 from '@gmvjs/real-virtuality4/arma3';

const session = new ViewerSession(createRegistry([arma3.engine]), arma3.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/real-virtuality4/arma3` | `arma3` | Arma 3 | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `rv4-p3d` | Arma 3 P3D (ODOL v68+) | `.p3d` | 🟡 бета |
| `rv4-class` | Arma 3: класс из config.bin (модель + камуфляж + снаряжение) | `.armacfg` | 🟡 бета |

## Архивы

- `rv4-pbo` — PBO (Arma 3) (`.pbo`)

## Текстуры

- `rv4-paa` — `.paa`, `.pac`

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/real-virtuality3` — разборщики P3D, PBO, PAA, config.bin

## Не сделано

- MLOD
- Анимации `.rtm`
- Enfusion (DayZ SA, Arma Reforger) — пакет `@gmvjs/enfusion`

## Лицензия

MIT
