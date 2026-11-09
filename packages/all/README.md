# @gmv/all — всё вместе

Мета-пакет для тех, кому нужны все движки сразу (например, браузерному расширению Game Model Viewer), и сборка «одним файлом» для `<script>`.

## Установка

```sh
npm i @gmv/core @gmv/all
```

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { allEngines } from '@gmv/all';

const session = new ViewerSession(createRegistry(allEngines));
```

`allEngines` задаёт порядок пресетов в списке игр. Отдельные движки тоже реэкспортируются: `import { xrayEngine, valveEngine } from '@gmv/all'`.

## Сборка для `<script>`

`@gmv/all/iife` → `dist/gmv.iife.js`: глобальный `GMV`, в котором ядро, все движки, рендерер и `GMV.mount(canvas)`.

```html
<script src="gmv.iife.js"></script>
<script type="module">
  const v = GMV.mount(document.querySelector('canvas'));
  await v.session.addFiles(input.files);
</script>
```

Пример — `examples/standalone.html`.

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

- `src/engines/index.ts` → `packages/all/src/index.ts`
- `src/standalone.ts` → `packages/all/src/standalone.ts`; сюда же `vite.iife.config.ts` и `examples/`
- Интеграционные тесты, которым нужны несколько движков сразу:
  - `test/registry.test.ts`, `test/session.test.ts`, `test/formats.test.ts`, `test/archives.test.ts`;
  - `test/metro.test.ts` (Metro → выгрузка X-Ray SDK);
  - части `normals`, `surface`, `scene`, `images`.

## Зависимости

`@gmv/core`, `@gmv/renderer`, `@gmv/codecs`, `@gmv/collada`, `@gmv/assimp` и все пакеты движков. Пакеты выпускаются одной версией, и `@gmv/all` всегда ссылается на совпадающие.
