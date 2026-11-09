# @gmvjs/source2 — Source 2 (Valve), via glTF export

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Source 2 (Valve; Dota 2, CS2, Half-Life: Alyx): a bridge for now; models exported to glTF/GLB (Source 2 Viewer / ValveResourceFormat) are read by the `assimp` format from [`@gmvjs/assimp`](../assimp/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/source2 @gmvjs/assimp
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/source2 jsr:@gmvjs/assimp
```

## Usage

The bridge format comes from `@gmvjs/assimp`; register its engine alongside:

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { assimpEngine } from '@gmvjs/assimp';
import gltf from '@gmvjs/source2/gltf';

const session = new ViewerSession(createRegistry([gltf.engine, assimpEngine]), gltf.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/source2/gltf` | `source2` | Source 2: Dota 2, CS2, Half-Life: Alyx — via glTF export | 🔌 bridge (via export) | the `assimp` format from `@gmvjs/assimp` |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/assimp` (peer) — the `assimp` format: glTF/GLB

## Not done yet

- Native `vmdl_c` / `vtex_c`

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
