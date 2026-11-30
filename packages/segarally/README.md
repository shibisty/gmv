# @gmvjs/segarally — Sega Rally Championship (PC)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Sega Rally Championship for Windows (1997, a port of the Saturn game) straight from its CD image: the four tracks with all their segments and textures, the in-game and menu cars with their liveries, wheels, sprite trees and other objects.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/segarally
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/segarally
```

## Usage

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import sr from '@gmvjs/segarally/sega-rally';

const session = new ViewerSession(createRegistry([sr.engine]), sr.preset.id);
await session.addArchives([track01Bin]); // the data track of the .cue: ISO 9660 is read from the raw sectors
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/segarally/sega-rally` | `sega-rally` | Sega Rally Championship (PC, 1997) | 🟡 beta | checked on the European v2.11 (Xplosiv) CD |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `segarally-mdl` | tracks (in place), cars and objects (side by side) with textures from the `.tex` of the same name | `.mdl` (+ `.tex`) | 🟡 beta |

- **Modules:** `.MDL` and `.TEX` are data-only PE DLLs; absolute pointers inside `.data` are marked by the base relocations.
- **Object blocks** (Saturn SGL style): `u16 points, u16 polygons`, then pointers — points (`s16 ×3`), polygons, texture table (or −1), vertex normals (Q14, or −1). A polygon: `u16` attribute (bit 0 — triangle, bit 6 — textured, bits 4/5 — H/V flip), `u16` colour (RGB555) or texture table offset, vertex references ×16.
- **Textures:** table entries are VDP1 commands (`CMDPMOD`, `CMDCOLR`, `CMDSRCA`, `CMDSIZE`), a textured quad maps the whole texture onto its corners (distorted sprites). Track `.TEX` modules hold two blocks packed with byte pair encoding (the Saturn decoder survives translated to x86 in `rally.exe`): texture memory and palettes in the Saturn layout (big-endian colours, left pixel in the high nibble). Other modules hold raw pairs (textures, palettes) per table, converted for the PC (little-endian, low nibble first). Palette index 0 is transparent.
- **Units:** cars are about 4 400 units long (1 000 per metre); track points are stored 16 times coarser.

## Dependencies

- `@gmvjs/core` — plugin API, CD image (ISO 9660) archive

## Not done yet

- `alpha.mdl` and other blocks with a different layout (menu animation frames), 8-bit textures that index the colour RAM (shown as grey)
- Placement of the track objects (trees, spectators — sprites placed by the game code), the `.bg` backgrounds, ghosts and camera data
- Gouraud shading of the untextured polygons

## License

MIT
