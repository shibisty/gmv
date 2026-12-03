# @gmvjs/idtech2 — id Tech 2

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

id Tech 2: Quake (BSP 29 / BSP2 maps, MDL with a skin and the `gfx/palette.lmp` palette) and Quake II (IBSP 38 / QBSP maps, MD2, PCX skins), the rerelease MD5 models of both games with their animations cut into the classic sequences, Quake / Quake II sprites, PAK archives that open by themselves from the "Game folder". Per-frame vertex animation; the shared frame code (`@gmvjs/idtech2/frames`) is also used by Quake III ([`@gmvjs/idtech3`](../idtech3/README.md)).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/idtech2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/idtech2
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { idtech2Engine } from '@gmvjs/idtech2';

const session = new ViewerSession(createRegistry([idtech2Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import quake from '@gmvjs/idtech2/quake';

const session = new ViewerSession(createRegistry([quake.engine]), quake.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/idtech2/quake` | `quake` | Quake (id Tech 2) — BSP maps, MDL models | 🟡 beta | also the rerelease (BSP2, `.lit`) |
| `@gmvjs/idtech2/quake2` | `quake2` | Quake II — BSP maps, MD2 models | 🟡 beta | also the rerelease (QBSP, hi-res textures) |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `quake-bsp` | Quake map: BSP 29 and BSP2 / 2PSB; miptex textures through `gfx/palette.lmp`, lightmap (RGB from `maps/<name>.lit`), brush entities, monsters / weapons / items (`progs/*.mdl`, boxes `maps/b_*.bsp`), sky hidden by default | `.bsp` | 🟡 beta |
| `quake2-bsp` | Quake II map: IBSP 38 and the rerelease QBSP; `.wal` textures (palette `pics/colormap.pcx`, a `.png`/`.tga` with the same name wins), RGB lightmap, surface flags (sky, nodraw, translucent), MD2 models of point entities; the 2D sky `env/<sky><side>` (worldspawn `sky`) as a cube around the map, hidden by default | `.bsp` | 🟡 beta |
| `idtech-mdl` | Quake MDL | `.mdl` | 🟡 beta |
| `idtech-md2` | Quake II MD2 | `.md2` | 🟡 beta |
| `kex-md5` | Quake / Quake II rerelease (KEX) MD5: `progs/<name>.md5mesh` and `models/…/md5/tris.md5mesh`. The one `.md5anim` holds every frame of the classic `.mdl` / `.md2` in order, so it is cut into the classic sequences by frame name and played at 10 frames per second; `.md5scale` (Quake II) hides joints on some frames. Skins: `progs/<name>_00_00.lmp` (Quake palette), `md5/<skin>.png` (Quake II). Told apart from Doom 3 MD5 by the KEX exporter header | `.md5mesh` (+ `.md5anim`, `.md5scale`) | 🟡 beta |
| `quake-sprite` | Quake sprite (IDSP v1: frames in the Quake palette, index 255 transparent, frame groups with their intervals) and Quake II sprite (IDS2: frames are `.pcx` paths): the frames side by side as 2D content and an animation that plays them in place | `.spr`, `.sp2` | 🟡 beta |

## Archives

- `pak` — Quake PAK (`.pak`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/idtech4` — the MD5 parser (`@gmvjs/idtech4/md5`) for the rerelease models

Shared BSP code (`@gmvjs/idtech2/bspcommon`: entities, angles, faces → meshes, lightmap atlas) is used by the Quake III maps of [`@gmvjs/idtech3`](../idtech3/README.md).

## Not done yet

- Light styles other than the first; animated (`+0…`) and scrolling textures are static
- Quake 2D sky (the two scrolling layers of the sky texture) — sky faces are only hidden

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
