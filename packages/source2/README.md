# @gmvjs/source2 — Source 2 (Valve), через экспорт glTF

Source 2 (Valve; Dota 2, CS2, Half-Life: Alyx): пока мост — модели, выгруженные в glTF/GLB (Source 2 Viewer / ValveResourceFormat), читает формат `assimp` из [`@gmvjs/assimp`](../assimp/README.md).

Плагин движка для [`@gmvjs/core`](../core/README.md): форматы, архивы и пресеты игр. Тяжёлые разборщики загружаются по требованию (`import()` внутри `load`), так что подключение пакета почти ничего не стоит, пока файл этого движка не открыт.

## Установка

```sh
npm i @gmvjs/core @gmvjs/source2 @gmvjs/assimp
```

## Подключение

Формат моста — из `@gmvjs/assimp`, его движок регистрируется рядом:

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { assimpEngine } from '@gmvjs/assimp';
import gltf from '@gmvjs/source2/gltf';

const session = new ViewerSession(createRegistry([gltf.engine, assimpEngine]), gltf.preset.id);
```

## Игры (подпути)

| Импорт | Пресет | Игра | Статус | Особенности |
|---|---|---|---|---|
| `@gmvjs/source2/gltf` | `source2` | Source 2: Dota 2, CS2, Half-Life: Alyx — через экспорт glTF | 🔌 мост (через экспорт) | формат `assimp` из `@gmvjs/assimp` |

## Зависимости

- `@gmvjs/core` — API плагинов, типы, архивы ZIP/папка, zlib, DDS/BC, геометрия
- `@gmvjs/assimp` (peer) — формат `assimp`: glTF/GLB

## Не сделано

- Нативные `vmdl_c` / `vtex_c`

## Лицензия

MIT
