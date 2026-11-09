# @gmvjs/all — everything together

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

A meta-package for those who need every engine at once (for example, the Game Model Viewer browser extension), and a single-file build for `<script>`.

## Installation

```sh
npm i @gmvjs/core @gmvjs/all
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/all
```

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { allEngines } from '@gmvjs/all';

const session = new ViewerSession(createRegistry(allEngines));
```

`allEngines` defines the order of presets in the game list. Individual engines are re-exported too: `import { xrayV1Engine, source1Engine } from '@gmvjs/all'`.

## Build for `<script>`

`@gmvjs/all/iife` → `dist/gmv.iife.js` (npm only: JSR publishes TypeScript sources, not builds): a global `GMV` with the core, every engine, the renderer and `GMV.mount(canvas)`.

```html
<script src="gmv.iife.js"></script>
<script type="module">
  const v = GMV.mount(document.querySelector('canvas'));
  await v.session.addFiles(input.files);
</script>
```

Example: `examples/standalone.html`.

## Dependencies

`@gmvjs/core`, `@gmvjs/renderer`, `@gmvjs/codecs`, `@gmvjs/collada`, `@gmvjs/assimp` and every engine package. The packages are released under one version, and `@gmvjs/all` always references matching ones.

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
