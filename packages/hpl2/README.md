# @gmvjs/hpl2 — HPL Engine 2

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

HPL Engine 2 (Frictional Games; Amnesia: The Dark Descent, A Machine for Pigs): Collada `.dae` models through the assimp bridge and `.mat` materials.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/hpl2 @gmvjs/assimp
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/hpl2 jsr:@gmvjs/assimp
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { hpl2Engine } from '@gmvjs/hpl2';

const session = new ViewerSession(createRegistry([hpl2Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import amfp from '@gmvjs/hpl2/amfp';

const session = new ViewerSession(createRegistry([amfp.engine]), amfp.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/hpl2/amnesia` | `amnesia` | Amnesia: The Dark Descent (HPL2) | 🟡 beta | — |
| `@gmvjs/hpl2/amfp` | `amfp` | Amnesia: A Machine for Pigs (HPL2) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `hpl2-dae` | HPL2 Collada (.dae) + .mat | `.dae` | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/assimp` — `loadWithAssimp`

## Not done yet

- Binary `.msh`
- Maps

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
