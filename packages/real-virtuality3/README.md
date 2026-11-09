# @gmvjs/real-virtuality3 — Real Virtuality 3 (Arma 2)

Real Virtuality 3 (Bohemia Interactive; Arma 2, Operation Arrowhead, DayZ Mod): архивы PBO, модели P3D ODOL (до v67), текстуры PAA/PAC, rapified `config.bin`; солдаты, форма и оружие собираются из классов конфига. Arma 3 — [`@gmvjs/real-virtuality4`](../real-virtuality4/README.md), он берёт отсюда разборщики.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/real-virtuality3 @gmvjs/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { realVirtuality3Engine } from '@gmvjs/real-virtuality3';

const session = new ViewerSession(createRegistry([realVirtuality3Engine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import arma2 from '@gmvjs/real-virtuality3/arma2';

const session = new ViewerSession(createRegistry([arma2.engine]), arma2.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/real-virtuality3/arma2` | `arma2` | Arma 2 / Operation Arrowhead / DayZ Mod | 🟡 бета | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `rv3-p3d` | Arma 2 P3D (ODOL) | `.p3d` | 🟡 бета |
| `rv3-class` | Arma 2: класс из config.bin (модель + камуфляж + снаряжение) | `.armacfg` | 🟡 бета |

## Архивы

- `pbo` — PBO (Arma, DayZ) (`.pbo`)

## Текстуры

- `paa` — `.paa`, `.pac`

## Для других пакетов

- `odolVersion(head)`, `ODOL_RV4` — версия P3D для `sniff`.
- `@gmvjs/real-virtuality3/load` (`loadP3d`, `loadClass`), `@gmvjs/real-virtuality3/pbo` (`openPbo`), `@gmvjs/real-virtuality3/paa` (`decodePaa`).

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/codecs` — LZO

## Не сделано

- MLOD
- Анимации `.rtm`

## Лицензия

MIT
