# @gmvjs/all — всё вместе

Мета-пакет для тех, кому нужны все движки сразу (например, браузерному расширению Game Model Viewer), и сборка «одним файлом» для `<script>`.

## Установка

```sh
npm i @gmvjs/core @gmvjs/all
```

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { allEngines } from '@gmvjs/all';

const session = new ViewerSession(createRegistry(allEngines));
```

`allEngines` задаёт порядок пресетов в списке игр. Отдельные движки тоже реэкспортируются: `import { xrayV1Engine, source1Engine } from '@gmvjs/all'`.

## Сборка для `<script>`

`@gmvjs/all/iife` → `dist/gmv.iife.js`: глобальный `GMV`, в котором ядро, все движки, рендерер и `GMV.mount(canvas)`.

```html
<script src="gmv.iife.js"></script>
<script type="module">
  const v = GMV.mount(document.querySelector('canvas'));
  await v.session.addFiles(input.files);
</script>
```

Пример — `examples/standalone.html`.

## Зависимости

`@gmvjs/core`, `@gmvjs/renderer`, `@gmvjs/codecs`, `@gmvjs/collada`, `@gmvjs/assimp` и все пакеты движков. Пакеты выпускаются одной версией, и `@gmvjs/all` всегда ссылается на совпадающие.

## Лицензия

MIT
