# @gmvjs/idtech4 — id Tech 4

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

id Tech 4: Doom 3 and Quake 4 — `.proc` levels (areas + entity models placed from the `.map`), MD5 (`.md5mesh` with a skeleton, `.md5anim` animations from the model folder), `.mtr` materials, pk4 archives (ZIP from the core, open by themselves from the "Game folder").

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/idtech4
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/idtech4
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { idtech4Engine } from '@gmvjs/idtech4';

const session = new ViewerSession(createRegistry([idtech4Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import doom3 from '@gmvjs/idtech4/doom3';

const session = new ViewerSession(createRegistry([doom3.engine]), doom3.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/idtech4/doom3` | `doom3` | Doom 3 — .proc levels, MD5 models (id Tech 4) | 🟡 beta | — |
| `@gmvjs/idtech4/quake4` | `quake4` | Quake 4 — .proc levels, MD5 models (id Tech 4) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `idtech4-proc` | Level geometry from dmap: Doom 3 `mapProcFile003` and Quake 4 `PROC "4"` (sky index, vertex colours); `_areaN` models are the world, other models are placed by the `.map` entity with the same `model` (`origin` + `rotation` rows); skies, flares and additive materials hidden by default (from the `.mtr`) | `.proc` (+ `.map`) | 🟡 beta |
| `idtech-md5` | Doom 3 MD5mesh | `.md5mesh` + `.md5anim` animations | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Dynamic lighting (levels are shown unlit) and material stages beyond the diffuse map
- Models of entities referenced by file (`.lwo` / `.ase` / `.md5mesh` in `model` keys) inside levels
- Doom 3 BFG Edition `.resources` and its binary formats

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
