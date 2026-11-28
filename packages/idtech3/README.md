# @gmvjs/idtech3 — id Tech 3

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

id Tech 3: Quake III Arena, Return to Castle Wolfenstein, Wolfenstein: Enemy Territory — IBSP 46 / 47 maps (planar faces, triangle soups, tessellated Bézier patches, lightmaps in the BSP or external `lm_*.tga`), shader scripts, MD3 and MDC (per-frame vertex animation), pk3 archives (ZIP from the core, open by themselves from the "Game folder"). The frame code comes from [`@gmvjs/idtech2`](../idtech2/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/idtech3 @gmvjs/idtech2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/idtech3 jsr:@gmvjs/idtech2
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { idtech3Engine } from '@gmvjs/idtech3';

const session = new ViewerSession(createRegistry([idtech3Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import quake3 from '@gmvjs/idtech3/quake3';

const session = new ViewerSession(createRegistry([quake3.engine]), quake3.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/idtech3/quake3` | `quake3` | Quake III Arena — BSP maps, MD3 models | 🟡 beta | — |
| `@gmvjs/idtech3/rtcw` | `rtcw` | Return to Castle Wolfenstein — BSP maps, MDC / MD3 | 🟡 beta | also RealRTCW |
| `@gmvjs/idtech3/et` | `et` | Wolfenstein: Enemy Territory — BSP maps, MDC / MD3 | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `idtech3-bsp` | id Tech 3 map (IBSP 46 / 47): shaders → textures (`scripts/*.shader`), lightmaps shifted by the overbright bit (`R_ColorShiftLightingBytes`), sky / additive effects hidden, brush entities, MD3 / MDC models of point entities (Quake III items, RTCW / ET `model` keys) | `.bsp` | 🟡 beta |
| `idtech-md3` | Quake III MD3 | `.md3` | 🟡 beta |
| `idtech-mdc` | RTCW / ET MDC: MD3 with compressed frames (base frame + 8-bit offsets, `R_MDC_DecodeXyzCompressed`) | `.mdc` | 🟡 beta |

Material resolver `idtech3-shader`: a shader name of an MD3 / MDC surface → the texture of its first drawn stage.

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/idtech2` — per-frame models (`@gmvjs/idtech2/frames`), BSP helpers (`@gmvjs/idtech2/bspcommon`)

## Not done yet

- MD3 tags and player assembly
- Skeletal MDS (RTCW) and MDM / MDX (ET)
- Shader effects: multi-stage blending, tcMod, deformVertexes (only the first stage's texture is shown); sky boxes
- Vertex-lit surfaces (lightmap −3) are drawn unlit; fog volumes

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
