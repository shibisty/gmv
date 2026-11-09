# @gmvjs/hpl1 — HPL Engine 1

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

HPL Engine 1 (Frictional Games; Penumbra: Overture, Black Plague, Requiem): Collada `.dae` models through the assimp bridge.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/hpl1 @gmvjs/assimp
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/hpl1 jsr:@gmvjs/assimp
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { hpl1Engine } from '@gmvjs/hpl1';

const session = new ViewerSession(createRegistry([hpl1Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import penumbra from '@gmvjs/hpl1/penumbra';

const session = new ViewerSession(createRegistry([penumbra.engine]), penumbra.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/hpl1/penumbra` | `penumbra` | Penumbra: Overture / Black Plague / Requiem (HPL1) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `hpl1-dae` | HPL1 Collada (.dae) | `.dae` | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/assimp` — `loadWithAssimp`

## Not done yet

- Maps

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
