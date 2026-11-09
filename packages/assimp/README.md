# @gmv/assimp — мост assimp

Открывает около 27 обменных форматов через [assimpjs](https://github.com/kovacsv/assimpjs) (WASM): glTF/GLB, FBX, OBJ, DAE, 3DS, Blend, STL, PLY, X, MD2/MD3/MD5, SMD, LWO, ASE, BVH, 3MF и другие. Скелеты и анимации подхватываются, если они есть в файле.

Через этот мост работают и пресеты других пакетов:
- Source 2 — glTF из внешних инструментов;
- CryEngine — через Cryengine Converter;
- HPL — Collada.

## Установка

```sh
npm i @gmv/core @gmv/assimp assimpjs
```

`assimpjs` — необязательная peer-зависимость: WASM грузится только при первом открытии файла.

```ts
import { createRegistry } from '@gmv/core';
import { assimpEngine, configureAssimp } from '@gmv/assimp';

configureAssimp({ baseUrl: '/static/assimp/', scripts: ['assimpjs.js'] }); // браузер: откуда грузить assimpjs
configureAssimp({ factory: () => require('assimpjs')() });                  // Node

const reg = createRegistry([assimpEngine]);
```

Страницам с CSP без `'unsafe-eval'` (расширения MV3) нужен пропатченный assimpjs. Скрипт `patch-assimp.mjs` переезжает сюда, в `scripts/`.

## Пресеты

Группа «Форматы (assimp)»:

| Пресет | Что открывает |
|---|---|
| `assimp-auto` | любой формат assimp |
| `gltf`, `fbx`, `obj`, `dae`, `3ds`, `blend`, `stl`, `ply`, `x`, `smd` | одноимённый формат |
| `md` | MD2, MD3, MD5 |
| `other` | прочие (LWO, BVH, DXF, 3MF, MS3D, ASE…) |

Подпутей по играм нет: это форматы, а не игры.

## API

- `assimpEngine`, `configureAssimp`, `ASSIMP_MISSING`, `ASSIMP_EXTENSIONS`, `convertScene`.
- Новое публичное `loadWithAssimp(files, main)`. Сейчас оно лежит в `engines/assimp/runtime`, им пользуется `@gmv/hpl`.

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

- `src/engines/assimp/` → `packages/assimp/src/` (3 файла, ~12 КБ).
- `apps/extension/scripts/patch-assimp.mjs` → `packages/assimp/scripts/`.

Тесты: `test/assimp.test.ts`.

## Зависимости

- `@gmv/core`
- `assimpjs` 0.0.10 (peer, необязательный)

## Не сделано

- Встроенные текстуры GLB/FBX
- Морф-цели
- Цвета вершин
