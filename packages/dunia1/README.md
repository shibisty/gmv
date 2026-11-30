# @gmvjs/dunia1 — Dunia Engine 1 (Far Cry 2, Avatar: The Game)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Dunia Engine 1 (Far Cry 2; James Cameron's Avatar: The Game; Dunia 2, Far Cry 3 and later, is not supported yet): `.fat/.dat` archives (FAT2 v5, LZO), Avatar `.pak` archives ("PAK!" v4: zlib table with file names, 64 KB LZO chunks), `.xbg` models, `.xbt` textures, `.mab` animations with root motion, character outfits, `.fc2level` levels (Far Cry 2).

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
| `dunia-xbg` | .xbg model (Far Cry 2, Avatar): skeleton from `.skeleton`, `.mab` animations (Avatar: from `animations/avatar`, `animations/corporation`, `animations/creatures/<creature>`) | `.xbg` + `.mab` animations | 🟡 beta |
| `dunia-level` | Far Cry 2: level (worlds/<world>/maps/*.fc2level is a 1×1 km map with objects; <world>.fc2level is the whole world) | `.fc2level` | 🟡 beta |

## Archives

- `dunia-fat` — Far Cry 2: .fat + .dat archives (`.fat`)
- `avatar-pak` — Avatar: The Game: `Data_Win32/*.pak` (data, patch on top, localization; sound and shaders are skipped)

## Textures

- `xbt` — `.xbt`

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/codecs` — LZO

## Not done yet

- Avatar: levels (`worlds/`, `levels/…/worldsectors`), scripted-event animations (`animations/scripted_event`)
- Facial animation
- Havok
- Exact RealTree trees, sky, terrain layer blending

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
