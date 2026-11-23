# @gmvjs/goldsrc — GoldSrc (Valve)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

GoldSrc (Valve; Half-Life 1, Counter-Strike 1.6): BSP v30 maps with textures from the map and from WAD3 libraries, the lightmap, brush entities, entity models and sprites, the sky; MDL v10 with skeleton and animations, textures inside the model or in an external `*T.mdl`, sequence groups `*01.mdl…`.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/goldsrc
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/goldsrc
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { goldsrcEngine } from '@gmvjs/goldsrc';

const session = new ViewerSession(createRegistry([goldsrcEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import cs16 from '@gmvjs/goldsrc/cs16';

const session = new ViewerSession(createRegistry([cs16.engine]), cs16.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/goldsrc/cs16` | `cs16` | Counter-Strike 1.6 | 🟡 beta | maps `cstrike/maps/*.bsp`; WADs, models and the sky are looked up in `cstrike`, then `cstrike_downloads`, `cstrike_hd`, `valve` |
| `@gmvjs/goldsrc/hl1` | `goldsrc` | Half-Life 1 | 🟡 beta | maps `valve/maps/*.bsp` |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `goldsrc-bsp` | GoldSrc BSP (v30) | `.bsp` | 🟡 beta |
| `goldsrc-mdl` | GoldSrc MDL (v10) | `.mdl` | 🟡 beta |

### Maps (BSP v30)

- **Geometry:** the world and brush entities (doors, walls, breakables) by texture; compile tools (`aaatrigger`, `clip`, `null`, `origin`, `skip`, `hint`, `bevel`, `sky`) and invisible entities (triggers, buy zones, bomb targets, ladders…) are skipped. Half-Life: Blue Shift maps (entities and planes lumps swapped) open too.
- **Textures:** miptex stored in the map, the rest from the WADs listed in worldspawn `wad` (looked up by file name in the mod folder, then in `valve`). `{` textures are alpha-tested, liquids (`!`) are translucent.
- **Lighting:** the RGB lightmap (16-unit luxels, light style 0) packed into an atlas.
- **Render modes:** `renderamt 0` entities are hidden (can be turned on), translucent texture/additive modes get per-vertex opacity, solid mode (4) is alpha-tested.
- **Entity models:** `.mdl` of point entities (`cycler`, `cycler_sprite`, `hostage_entity` with the default `models/scientist.mdl`…) in the first frame of their first sequence; sprites (`env_sprite` grass and decorations) as two crossed quads, glows and additive flares are skipped.
- **Sky:** `gfx/env/<skyname>{ft,rt,bk,lf,up,dn}.tga` as a cube around the map, hidden by default.

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Decals (`infodecal`, `decals.wad`), animated texture frames (`+0…+9`), sprites facing the camera, light styles other than 0
- WAD files on their own (browsing a texture library) and `.spr` outside maps

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
