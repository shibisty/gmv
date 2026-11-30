# @gmvjs/dunia1 — Dunia Engine 1 (Far Cry 2, Avatar: The Game)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Dunia Engine 1 (Far Cry 2; James Cameron's Avatar: The Game; Dunia 2, Far Cry 3 and later, is not supported yet): `.fat/.dat` archives (FAT2 v5, LZO), Avatar `.pak` archives ("PAK!" v4: zlib table with file names, 64 KB LZO chunks), `.xbg` models, `.xbt` textures, `.mab` animations with root motion, character outfits, Avatar characters assembled from kits, levels (Far Cry 2 `.fc2level`, Avatar `.avlevel`).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/dunia1 @gmvjs/codecs
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/dunia1 jsr:@gmvjs/codecs
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { dunia1Engine } from '@gmvjs/dunia1';

const session = new ViewerSession(createRegistry([dunia1Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import farcry2 from '@gmvjs/dunia1/farcry2';

const session = new ViewerSession(createRegistry([farcry2.engine]), farcry2.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/dunia1/farcry2` | `farcry2` | Far Cry 2 (2008) | 🟡 beta | — |
| `@gmvjs/dunia1/avatar` | `avatar` | James Cameron's Avatar: The Game (2009) | 🟡 beta | `.pak` archives |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `dunia-xbg` | .xbg model (Far Cry 2, Avatar): skeleton from `.skeleton`, `.mab` animations (Avatar: from `animations/avatar`, `animations/corporation`, `animations/creatures/<creature>`, and the cut-scene clips of `animations/scripted_event` picked by the rig: by the highest bone and the creature's name) | `.xbg` + `.mab` animations | 🟡 beta |
| `dunia-kit` | Avatar: an assembled character or creature — characters/<kit>/<archetype>.avchar from the archetypes of `entitylibrary_full.fcb`: the kit (compiled into the archetype as Dunia binary XML) gives slots and parts with required/excluded tags, the archetype its tags; the parts are joined on one skeleton with the `.mab` animations | `.avchar` | 🟡 beta |
| `dunia-level` | Level. Far Cry 2: worlds/<world>/maps/*.fc2level is a 1×1 km map with objects, <world>.fc2level is the whole world. Avatar: worlds/<world>/<world>.avlevel — the map from game.xml with terrain (`levels/<map>/generated/sdat/sd<N>.csdat`, version 9; layers with ProjAxis 0/1 — cliffs — projected from the side), sector objects (`worldsectors/worldsector<N>`, `landmarknear<N>`, `landmarkfar_<N>`) and world objects (`<world>.mapsdata.fcb`, `.omnis.fcb`) | `.fc2level`, `.avlevel` | 🟡 beta |

## Archives

- `dunia-fat` — Far Cry 2: .fat + .dat archives (`.fat`)
- `avatar-pak` — Avatar: The Game: `Data_Win32/*.pak` (data, patch on top, localization; sound and shaders are skipped)

## Textures

- `xbt` — `.xbt`

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/codecs` — LZO

## Not done yet

- Avatar: RealTree trees (`.rtx`: the header is as in Far Cry 2, the branch nodes differ) — shown as markers; terrain atlases (`sdat/atlas*`); kit colour variants (colour libraries of the parts); the game picks kit parts at random by weight — here the first part with the highest weight
- Facial animation
- Havok
- Exact RealTree trees, sky, terrain layer blending

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
