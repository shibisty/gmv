# @gmvjs/gamebryo — Gamebryo (Bethesda)

Gamebryo (Bethesda; Fallout 3, New Vegas): NIF 20.2.0.7 со скинингом, поиск `skeleton.nif`, анимации `.kf` (в том числе B-сплайны), архивы BSA v103–105 (zlib, LZ4). Skyrim LE/SE — Creation Engine 1, [`@gmvjs/creation1`](../creation1/README.md): он берёт отсюда разбор NIF/KF/BSA.

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/gamebryo @gmvjs/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { gamebryoEngine } from '@gmvjs/gamebryo';

const session = new ViewerSession(createRegistry([gamebryoEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import fnv from '@gmvjs/gamebryo/fnv';

const session = new ViewerSession(createRegistry([fnv.engine]), fnv.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/gamebryo/fo3` | `fo3` | Fallout 3 | ✅ стабильно | — |
| `@gmvjs/gamebryo/fnv` | `fnv` | Fallout: New Vegas | ✅ стабильно | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `gamebryo-nif` | NetImmerse/Gamebryo NIF | `.nif` + анимации `.kf` | ✅ стабильно |

## Архивы

- `bsa` — Bethesda BSA (v103–105) (`.bsa`)

## Для других пакетов

- `nifBsver(head)`, `isNif(head)`, `bsaVersion(head)` — версии из заголовков (для `sniff`).
- `@gmvjs/gamebryo/load` — `loadNif(file, ctx)`: NIF → модель с подбором `skeleton.nif`.
- `@gmvjs/gamebryo/bsa` — `openBsa(file)`.

`gamebryo-nif` отдаёт NIF Skyrim и новее (bsver ≥ 83) формату `creation-nif` (уверенность 0.5 против 1), а без `@gmvjs/creation1` читает их сам.

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/codecs` — LZ4

## Не сделано

- Oblivion/Morrowind (NIF до 20.2.0.7)

## Лицензия

MIT
