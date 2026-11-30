# @gmvjs/unreal3 — Unreal Engine 3

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Unreal Engine 3: natively, Unreal Tournament 3 packages (version 512; `.upk`, `.u`, LZO/zlib-compressed packages): SkeletalMesh with AnimSet animations, characters assembled from parts (`DefaultCustomChar.ini`) with a weapon in the hand, StaticMesh, maps (`.ut3`: level BSP, terrain, StaticMesh actors), Texture2D (including streamed mips from the owning package) and materials. Other UE3 games (Gears of War, Mass Effect, BioShock Infinite…) through ActorX PSK/PSKX/PSA exported by UModel / FModel; PSK parsing comes from [`@gmvjs/unreal2`](../unreal2/README.md).

Xbox 360 packages (`.xxx`, Silent Hill: Downpour, version 756) open too: big-endian tables, LZX-compressed chunks, packages compressed as a whole (Core/Engine), the v584/v623 summary fields. They can be read straight from the disc image (`.iso`, XDVDFS in `@gmvjs/core`): Texture2D (Xenon tiling, mips in `.tfc` texture caches, LZX bulk data), StaticMesh, SkeletalMesh (packed positions) with AnimSet animations; materials of cooked Material objects take their textures from the native FMaterial resource. Levels are archive entries `<package>.ue3lvl` (static mesh actors and StaticMeshCollectionActor matrices, BSP, terrain); a persistent level also gets an entry with all its streaming levels (a whole chapter). Decompressed chunks of all packages share one 384 MB budget (`chunkLru`).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/unreal3 @gmvjs/unreal2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/unreal3 jsr:@gmvjs/unreal2
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { unreal3Engine } from '@gmvjs/unreal3';

const session = new ViewerSession(createRegistry([unreal3Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import ue3 from '@gmvjs/unreal3/ue3';

const session = new ViewerSession(createRegistry([ue3.engine]), ue3.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/unreal3/ut3` | `ut3` | Unreal Tournament 3 — characters, weapons, static meshes, maps | 🟡 beta | — |
| `@gmvjs/unreal3/silent-hill-downpour` | `silent-hill-downpour` | Silent Hill: Downpour (Xbox 360) — characters, monsters, weapons, levels and whole chapters straight from the disc image | 🟡 beta | — |
| `@gmvjs/unreal3/ue3` | `ue3` | Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…) — PSK/PSA export | 🔌 bridge (via export) | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `ue3-skeletalmesh` | Unreal Engine 3: SkeletalMesh with AnimSet animations (from a .upk package) | `.ue3skm` | 🟡 beta |
| `ue3-staticmesh` | Unreal Engine 3: StaticMesh (from a .upk package) | `.ue3sm` | 🟡 beta |
| `ue3-map` | Unreal Engine 3: map (BSP, terrain with layers, StaticMesh actors, SkeletalMesh actors in bind pose) | `.ut3` | 🟡 beta |
| `ue3-level` | Unreal Engine 3: a level of an open package (StaticMesh, collections, BSP, terrain; optionally with its streaming levels) | `.ue3lvl` | 🟡 beta |
| `ue3-character` | Unreal Tournament 3: character assembled from parts (DefaultCustomChar.ini), weapon in the WeaponPoint socket, red/blue team skins | `.ue3char` | 🟡 beta |
| `unreal3-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + `.psa` animations | 🔌 bridge (via export) |

## Archives

- `ue3` — Unreal Engine 3 packages (.upk, .u; LZO/zlib-compressed; Xbox 360 .xxx — big-endian, LZX) (`.upk`, `.u`, `.xxx`)
- `ue3-chars` — Unreal Tournament 3 characters (DefaultCustomChar.ini) (`.ini`)

## Textures

- `ue3-texture` — `.ue3tex`

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/unreal2` — PSK/PSA parsing
- `@gmvjs/codecs` — LZO, LZX / XMemCompress (compressed packages and bulk data)

## Not done yet

- UT3 maps (`.ut3`: StaticMeshComponent instances, terrain, BSP), other UE3 games natively (layouts differ per game)
- Morph targets, sockets / weapon attachment, material blending beyond the diffuse texture
- Animation packages are matched by bone names; additive animations are shown as is

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
