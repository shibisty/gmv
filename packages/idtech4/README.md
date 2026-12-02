# @gmvjs/idtech4 — id Tech 4

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

id Tech 4: Doom 3, DOOM 3 BFG Edition and Quake 4 — `.proc` levels (areas + entity models placed from the `.map`, including `.lwo` / `.ase` model files and entityDef models), BFG `.resources` archives with binary levels (`.bproc`), static models (`.blwo` / `.base`) and images (`.bimage`), MD5 (`.md5mesh` with a skeleton, `.md5anim` animations from the model folder), `.mtr` materials, pk4 archives (ZIP from the core, open by themselves from the "Game folder").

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
| `@gmvjs/idtech4/doom3-bfg` | `doom3-bfg` | DOOM 3 BFG Edition — .bproc levels, models (id Tech 4) | 🟡 beta | — |
| `@gmvjs/idtech4/quake4` | `quake4` | Quake 4 — .proc levels, MD5 models (id Tech 4) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `idtech4-proc` | Level geometry from dmap: Doom 3 `mapProcFile003` and Quake 4 `PROC "4"` (sky index, vertex colours); `_areaN` models are the world, other models are placed by the `.map` entity with the same `model` (`origin` + `rotation` rows); skies, flares and additive materials hidden by default (from the `.mtr`) | `.proc` (+ `.map`) | 🟡 beta |
| `idtech4-bproc` | DOOM 3 BFG binary level (`PRO\x01`): the same models as `.proc` in the binary render model form (BRM); the `.map` is taken from `maps/<map>.map` | `generated/maps/**/*.bproc` | 🟡 beta |
| `idtech4-brm` | DOOM 3 BFG static model (BRM 108: big-endian counts, half-float UV, byte normals) | `.blwo`, `.base` | 🟡 beta |
| `idtech-md5` | Doom 3 MD5mesh | `.md5mesh` + `.md5anim` animations | 🟡 beta |

Entity models in levels: a `model` key naming a `.proc` model, a `.lwo` / `.ase` file (for BFG, its `generated/rendermodels/*.blwo` / `.base`), or none, then the `model` of the classname's entityDef (`def/*.def`, following `inherit`). Placement: `origin` + `rotation` rows, or `angle` (yaw).

## Archives and images

| id | What | Files |
|---|---|---|
| `idtech4-resources` | DOOM 3 BFG archive (magic `0xD000000D`, big-endian table); opened by itself from the "Game folder", except `_sound_*`. Images `generated/images/<name>#__UUCC.bimage` are indexed by `<name>` (diffuse usage first) | `.resources` |
| `bimage` (codec) | DOOM 3 BFG image: RGBA8, L8A8, luminance / intensity / alpha, RGB565, DXT1, DXT5; YCoCg DXT5 diffuse maps converted as in the BFG shaders, DXT5 normal maps (X in alpha); alpha of alpha-tested diffuse maps from their coverage map | `.bimage` |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Dynamic lighting (levels are shown unlit) and material stages beyond the diffuse map
- Animated entities inside levels (`.md5mesh` and modelDef models: characters, monsters, `func_animate`), particles (`.prt`)
- LWOB (LightWave 5) models; BFG binary MD5 (`.bmd5mesh` / `.bmd5anim`)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
