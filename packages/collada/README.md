# @gmvjs/collada — fast Collada (.dae) parsing

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

A lightweight `.dae` parser without WASM: geometry (`triangles`, `polylist`), UVs, normals, materials and scene nodes. Needed where assimp is overkill: BeamNG vehicle flexbodies are built from hundreds of `.dae` files, and each must be parsed quickly and synchronously.

## Installation

```sh
npm i @gmvjs/core @gmvjs/collada
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/collada
```

```ts
import { parseCollada } from '@gmvjs/collada';

const scene = parseCollada(text);
```

Exports: `parseCollada`, types `ColladaScene`, `ColladaMesh`, `ColladaOptions`.

This is not an engine plugin: there are no formats or presets here. To open a `.dae` in the viewer, use `@gmvjs/assimp` (full Collada with skeletons and animations).

## Dependencies

- `@gmvjs/core` — types and geometry

Used by: `@gmvjs/torque3d`.

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
