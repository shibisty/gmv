# @gmv/collada — быстрый разбор Collada (.dae)

Лёгкий разборщик `.dae` без WASM: геометрия (`triangles`, `polylist`), UV, нормали, материалы и узлы сцены. Нужен там, где assimp избыточен: flexbody машин BeamNG собираются из сотен `.dae`, и каждый должен разбираться быстро и синхронно.

## Установка

```sh
npm i @gmv/core @gmv/collada
```

```ts
import { parseCollada } from '@gmv/collada';

const scene = parseCollada(text);
```

Экспорт: `parseCollada`, типы `ColladaScene`, `ColladaMesh`, `ColladaOptions`.

Это не плагин движка: форматов и пресетов здесь нет. Открыть `.dae` в просмотрщике можно через `@gmv/assimp` (полный Collada со скелетами и анимациями).

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

`src/engines/collada/` → `packages/collada/src/` (2 файла, ~13 КБ). Тесты — в `test/beamng.test.ts` (разбор flexbody).

## Зависимости

- `@gmv/core` — типы и геометрия

Кто использует: `@gmv/beamng`.
