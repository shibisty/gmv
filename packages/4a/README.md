# @gmvjs/4a — 4A Engine

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

4A Engine (Metro 2033, Metro: Last Light, Metro 2033 Redux, Metro: Last Light Redux): `content.vfi` + `.vfs` archives (QuickLZ, Metro 2033; Steam patches `content.upk0…3` on top — new levels `l08_market_launch`, `l16_frontline_launch`, patched `level.bin` without field names), `content.vfx` + `.vfs` archives (QuickLZ in Last Light with `patch.vfx0`, linked LZ4 blocks in Redux), levels with `level.bin` objects (Metro 2033: debug-named config; Last Light / Redux: config without field names, classes by crc32; things on characters — helmets, gas masks, pouches, head lamps — placed by the attachment bone or locator of the character's skeleton in the bind pose) and baked lighting, `.model/.mesh/.skeleton` models (Last Light / Redux: LODs and an embedded skeleton in the `.model` or a `.skeleton.bin`; model presets — wet, bloody, character heads — as a «Вариант» option and from `visual@preset` in levels; collision parts hidden; cloth `softbodies/*.model` with the rest shape from `.sftmdl_pc`), `.motion` animations (Metro 2033), `.m2` animations (Last Light with the full `.m3` block alongside, Redux: compressed tracks, quadratic B-splines, delta animations; face animations change only the bones below `bip01_head` and are offered as a layer over body animations, the character's base face from the model by default), `.512/.1024/.2048/.4096` textures (Crunch `.512c/.1024c` in Last Light), `_bump` maps.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/4a
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/4a
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { fourAEngine } from '@gmvjs/4a';

const session = new ViewerSession(createRegistry([fourAEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import metro2033 from '@gmvjs/4a/metro2033';

const session = new ViewerSession(createRegistry([metro2033.engine]), metro2033.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/4a/metro2033` | `metro2033` | Metro 2033 (2010) | 🟡 beta | — |
| `@gmvjs/4a/last-light` | `metro-last-light` | Metro: Last Light (2013) | 🟡 beta | Crunch textures; animations `.m2/.m3` are not read yet |
| `@gmvjs/4a/metro2033-redux` | `metro2033-redux` | Metro 2033 Redux (2014) | 🟡 beta | animations `.m2` are not read yet |
| `@gmvjs/4a/last-light-redux` | `metro-last-light-redux` | Metro: Last Light Redux (2014) | 🟡 beta | animations `.m2` are not read yet |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `4a-level` | 4A: level (maps/<level>/level + level.geom_pc) | by path `/(^|\/)maps\/[^/]+\/level$/` | 🟡 beta |
| `4a-model` | 4A: model (.model, .mesh + .skeleton) | `.model`, `.mesh` + `.motion` / `.m2` animations | 🟡 beta |

## Archives

- `4a-vfi` — 4A: .vfi index + .vfs data (Metro 2033) (`.vfi`)
- `4a-vfx` — 4A: .vfx index + .vfs data (Last Light, Redux) (`.vfx`, with `patch.vfx0`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/codecs` — LZ4 (Redux archives), Crunch (Last Light textures)

## Not done yet

- Detail textures
- Metro Redux, Last Light, Exodus (the layouts are known)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
