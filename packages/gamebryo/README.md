# @gmv/gamebryo — Gamebryo (Bethesda)

Gamebryo (Bethesda; Fallout 3, New Vegas): NIF 20.2.0.7 со скинингом, поиск `skeleton.nif`, анимации `.kf` (в том числе B-сплайны), архивы BSA v103–105 (zlib, LZ4). Skyrim LE/SE — Creation Engine 1, [`@gmv/creation1`](../creation1/README.md): он берёт отсюда разбор NIF/KF/BSA.

Плагин движка для [`@gmv/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmv/core @gmv/gamebryo @gmv/codecs
```

## Подключение

Весь движок (все игры):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { gamebryoEngine } from '@gmv/gamebryo';

const session = new ViewerSession(createRegistry([gamebryoEngine]));
```

Одна игра — подпуть пакета (пресет игры и движок, ограниченный этой игрой):

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import fnv from '@gmv/gamebryo/fnv';

const session = new ViewerSession(createRegistry([fnv.engine]), fnv.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmv/gamebryo/fo3` | `fo3` | Fallout 3 | ✅ стабильно | — |
| `@gmv/gamebryo/fnv` | `fnv` | Fallout: New Vegas | ✅ стабильно | — |

## Форматы

| id | Что | Файлы | Статус |
|---|---|---|---|
| `gamebryo-nif` | NetImmerse/Gamebryo NIF | `.nif` + анимации `.kf` | ✅ стабильно |

## Архивы

- `bsa` — Bethesda BSA (v103–105) (`.bsa`)

## Для других пакетов

- `nifBsver(head)`, `isNif(head)`, `bsaVersion(head)` — версии из заголовков (для `sniff`).
- `@gmv/gamebryo/load` — `loadNif(file, ctx)`: NIF → модель с подбором `skeleton.nif`.
- `@gmv/gamebryo/bsa` — `openBsa(file)`.

`gamebryo-nif` отдаёт NIF Skyrim и новее (bsver ≥ 83) формату `creation-nif` (уверенность 0.5 против 1), а без `@gmv/creation1` читает их сам.

## Зависимости

- `@gmv/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmv/codecs` — LZ4

## Не сделано

- Oblivion/Morrowind (NIF до 20.2.0.7)

## Лицензия

MIT
