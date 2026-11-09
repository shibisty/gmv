# @gmvjs/assimp — the assimp bridge

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Opens about 27 interchange formats through [assimpjs](https://github.com/kovacsv/assimpjs) (WASM): glTF/GLB, FBX, OBJ, DAE, 3DS, Blend, STL, PLY, X, MD2/MD3/MD5, SMD, LWO, ASE, BVH, 3MF and more. Skeletons and animations are picked up if the file has them.

Presets of other packages also work through this bridge:
- Source 2: glTF from external tools;
- CryEngine: via Cryengine Converter;
- HPL — Collada.

## Installation

```sh
npm i @gmvjs/core @gmvjs/assimp
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/assimp
```

`assimpjs` is an optional dependency (`optionalDependencies`): the WASM is loaded only when a file is opened for the first time.

```ts
import { createRegistry } from '@gmvjs/core';
import { assimpEngine, configureAssimp } from '@gmvjs/assimp';

configureAssimp({ baseUrl: '/static/assimp/', scripts: ['assimpjs.js'] }); // browser: where to load assimpjs from
configureAssimp({ factory: () => require('assimpjs')() });                  // Node

const reg = createRegistry([assimpEngine]);
```

Pages with a CSP without `'unsafe-eval'` (MV3 extensions) need a patched assimpjs. The `patch-assimp.mjs` script lives in `scripts/`.

## Presets

The "Formats (assimp)" group:

| Preset | What it opens |
|---|---|
| `assimp-auto` | any assimp format |
| `gltf`, `fbx`, `obj`, `dae`, `3ds`, `blend`, `stl`, `ply`, `x`, `smd` | the format of the same name |
| `md` | MD2, MD3, MD5 |
| `other` | the rest (LWO, BVH, DXF, 3MF, MS3D, ASE…) |

There are no game subpaths: these are formats, not games.

## API

- `assimpEngine`, `configureAssimp`, `ASSIMP_MISSING`, `ASSIMP_EXTENSIONS`, `convertScene`.
- The public `loadWithAssimp(files, main)`, used by `@gmvjs/hpl1` and `@gmvjs/hpl2`.

## Dependencies

- `@gmvjs/core`
- `assimpjs` 0.0.10 (optional)

## Not done yet

- Embedded GLB/FBX textures
- Morph targets
- Vertex colors

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
