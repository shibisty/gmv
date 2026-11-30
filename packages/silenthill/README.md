# @gmvjs/silenthill — Silent Hill (PlayStation)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Silent Hill (Konami, PlayStation, 1999) straight from its CD image: the data archive `SILENT.` indexed by the file table of the executable, characters and monsters (`.ILM`) with skeletons and animations (`.ANM`), map chunks (`.IPD`) and whole maps with their shared props (`_GLB.PLM`), textures (`.TIM`).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/silenthill
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/silenthill
```

## Usage

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import sh1 from '@gmvjs/silenthill/silent-hill-1';

const session = new ViewerSession(createRegistry([sh1.engine]), sh1.preset.id);
await session.addArchives([binFile]); // the .bin of the .cue: ISO 9660 is read from the image, SILENT. opens by itself
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/silenthill/silent-hill-1` | `silent-hill-1` | Silent Hill (PlayStation, 1999) | 🟡 beta | checked on the NTSC-U 1.1 release (SLUS-00707) |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `sh1-ilm` | character or monster with skeleton and animation | `.ilm` (+ `ANIM/*.anm`, `CHARA/*.tim`) | 🟡 beta |
| `sh1-map` | map chunk, or a whole map (all chunks with the shared props) | `.ipd`, `.sh1map` | 🟡 beta |
| `sh1-plm` | shared map props / item models side by side | `.plm` | 🟡 beta |

Archive `sh1-silent`: `SILENT.` with the table found in the executable (`SLUS_007.07`, `SLES_015.14`, `SLPM_861.92`) passed along as a companion. Codec `sh1-tim`: TIM images.

- **File table:** 12-byte entries — start sector (19 bits) and size in 256-byte blocks (13 bits), path index, eight 6-bit name characters, type; files of `HILL.` (XA audio, video) are not exposed. Every map gets an extra entry `BG/<map>.sh1map`.
- **LM models** (`.ILM`, `.PLM`, inside `.IPD`): models with meshes of textured triangles and quads; a mesh writes its vertices to shared slots, primitives take corners from the slots — character joints use the vertices of the neighbouring bone. Texture per material (`<name>.TIM`), palette row per primitive.
- **Characters:** a model per bone part (bone number in the first two characters of the name); skeleton and keyframes from the ANM of the character (`HERO` → `HB_BASE`, `LISA` → `LS`, `DARIA` → `DA`…). Variant parts (hands holding a weapon) are hidden by default.
- **Animations:** ANM keyframes are full poses (translations `<< shift`, rotations 3×3 Q0.7); the game cuts them into clips with tables of its code, so the frames are one timeline.
- **Maps:** a chunk is 40×40 m at its chunk coordinates; instances are models of the chunk's own LM or of `<map>_GLB.PLM` with Q3.12 rotation and Q8 translation. Units: 256 per metre.

Format knowledge comes from the [Silent Hill decompilation project](https://github.com/Vatuu/silent-hill-decomp) (file table, LM, ANM and IPD layouts).

## Dependencies

- `@gmvjs/core` — plugin API, CD image (ISO 9660) archive, level builder, skeleton

## Not done yet

- Animation clips (frame ranges are in the game code), the player's extra frame files (`HB_M*`)
- Item models `.TMD`, billboards and collision of the map chunks, cutscene data (`.DMS`)
- Other releases than NTSC-U 1.1 are not checked

## License

MIT
