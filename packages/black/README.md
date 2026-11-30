# @gmvjs/black — Black (PS2)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Black (Criterion Games, PlayStation 2, 2006) straight from its DVD image: whole levels with the world geometry, the shadow bakes, the placed props and all textures.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/black
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/black
```

## Usage

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import black from '@gmvjs/black/black';

const session = new ViewerSession(createRegistry([black.engine]), black.preset.id);
await session.addArchives([blackIso]); // ISO 9660 is read straight from the image
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/black/black` | `black` | Black (PlayStation 2, 2006) | 🟡 beta | checked on the NTSC-U disc (SLUS-21376) |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `black-level` | a level unit, or the whole level (all units of the folder) | `levels/level_NN/unit_NN.bin`, `levels/level_NN/level.awd` | 🟡 beta |

- **Units:** `u32 0x18`, then 16 section offsets: [6] world chunk list, [7] model dictionary, [8] texture dictionary, [10] placements (row-vector matrix + model id). Dictionaries: a 64-bit type hash, count, header size, then `(u64 id, u32 offset)` entries.
- **Textures:** TEX0 in the header, then a DMA list of GIF packets (BITBLTBUF / TRXPOS / TRXREG + IMAGE) for every mip level and the CLUT. The data is uploaded in one pixel format (PSMCT32 / PSMCT16) and sampled in another (PSMT8 / PSMT4), so the textures are read through an emulation of the 4 MB GS memory with the PS2 block and column layouts. The CLUT is the last upload: its own block or a free corner of the image buffer.
- **Geometry:** every material part is a VIF packet for VU1 (DMA `ret`): batches of `UNPACK` into three interleaved slots — position (V4-32 floats or V4-16 ÷128), UV (V2-16 ÷4096; V4-16 = diffuse + lightmap UV) and colour (V4-8, 0x80 = 1.0; normals when material flag 2 is set) — closed by `ITOP` and drawn as triangle strips with the ADC bit in W. World batches in 16-bit coordinates are relative to a 128 m cell that the batch does not record: the cell is the one that puts the batch into its part's bounding box.
- **World:** chunks of parts per material; 16 bytes before the parts: flags and relative pointers to the textures (shadow bake, diffuse). Shadow bakes are dark layers blended by their alpha; they are merged into one lightmap atlas as brightness `1 − A`.
- **Props:** models with groups per material and LOD (the nearest one is shown), optional node hierarchies, prelit vertex colours; placed with the matrices of section [10].

## Dependencies

- `@gmvjs/core` — plugin API, DVD image (ISO 9660) archive

## Not done yet

- Characters, weapons and vehicles (`chars/`, `fpguns/*.db`, `stlevel.bin`), animations
- Untextured extra passes (reflections), the far versions of the terrain and trees, water and sky
- Collision (`collide.awd`), AI and emitters (`*.awd`), sounds and videos

## License

MIT
