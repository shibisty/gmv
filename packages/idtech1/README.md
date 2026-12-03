# @gmvjs/idtech1 — id Tech 1 (Doom)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

id Tech 1: Doom, The Ultimate Doom, Doom II, Final Doom (TNT: Evilution, The Plutonia Experiment) and the 2024 rerelease with its add-ons (No Rest for the Living, the Master Levels, SIGIL, Legacy of Rust), and Doom 64 (the 2020 remaster). WADs open as archives of levels; a level is built in 3D with its walls, floors and ceilings, sector light, items and monsters, textured from its own WAD, its resource WADs and the IWAD.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/idtech1
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/idtech1
```

## Usage

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import doom2 from '@gmvjs/idtech1/doom2';

const session = new ViewerSession(createRegistry([doom2.engine]), doom2.preset.id);
const folder = session.addFolder(gameFolderFiles); // the rerelease folder: doom2.wad, nerve.wad, id1.wad, id1-res.wad…
await session.openFolderArchives(folder);          // every WAD opens as an archive: maps/map01.doommap…
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/idtech1/doom` | `doom` | Doom / The Ultimate Doom, SIGIL | 🟡 beta | checked on `DOOM.WAD` (DOS and rerelease), `sigil.wad` |
| `@gmvjs/idtech1/doom2` | `doom2` | Doom II, Final Doom, No Rest for the Living, the Master Levels, Legacy of Rust | 🟡 beta | checked on `DOOM2.WAD`, `nerve.wad`, `id1.wad` |
| `@gmvjs/idtech1/doom64` | `doom64` | Doom 64 (the 2020 remaster by Nightdive) | 🟡 beta | checked on every level of `DOOM64.WAD` |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `doom-wad` (archive) | IWAD / PWAD: levels and the lumps by namespace (`flats/`, `sprites/`, `patches/`, `lumps/`) | `.wad` | 🟡 beta |
| `doom-map` | a level: walls, floors, ceilings (hidden), sector light, items and monsters | `.doommap` (virtual, inside the archive) | 🟡 beta |

- **Walls:** per sidedef, as `r_segs.c` draws them: the middle texture of a one-sided line from floor to ceiling, the upper and lower textures of a two-sided line where the neighbouring ceiling is lower or the floor higher (no upper wall between two sky ceilings), the masked middle texture (alpha test, not tiled vertically). Pegging flags 8 / 16 and the sidedef offsets are applied; composite textures are assembled from `TEXTURE1/2` and `PNAMES` (tall patches too).
- **Floors and ceilings:** the convex polygon of every subsector (vanilla nodes or ZDoom extended XNOD / ZNOD), cut from the map bounds by the BSP partition lines down to it and then by its own segs; world-aligned 64×64 flats. `F_SKY1` ceilings are left open.
- **Light:** the sector light level as vertex shade, with the game's fake contrast (walls along x darker, along y lighter).
- **Things:** the spawn frame of every thing type (`info.c`) as two crossed quads of the front rotation (`A1`, `A0` or the mirrored half of a pair such as `A2A8`), with the sprite offsets; hanging things from the ceiling. Things of every skill level are shown; multiplayer-only things are not.
- **Resources:** a level looks up textures, flats, sprites and `PLAYPAL` in its own WAD first, then in the resource WADs named after it in the same folder (`id1-res.wad`, `id1-tex.wad` for `id1.wad`) and `id24res.wad`, then in the IWAD of its kind (`E1M1`… → `doom.wad`, `MAP01`… → `doom2.wad`), preferably from the same folder; names still missing are looked up in the other WADs without levels in the same folder.
- **Doom 64:** every level is a WAD of its own inside `MAP01`…; vertices are 16.16, sides and sectors name their textures by a 16-bit hash of the lump name (as Doom 64 EX does) among the PNG lumps between `T_START` and `T_END`; floors and ceilings are the subsector polygons of `LEAFS`; the five colours of a sector (`LIGHTS`, below 256 a grey level) are vertex colours — the floor, the ceiling, things, and walls blended from the lower to the upper colour (`ML_BLENDING`); middle textures of two-sided lines only with `ML_DRAWMIDTEXTURE`, tiled over the opening. Sprites are PNG with `grAb` offsets; monster variants go through the palette lumps (`PALTROO1` — the nightmare imp, `PALBOSS1` — the baron). The thing table comes from Doom 64 EX, things keep their height (`z`).
- **Units:** map units; X east, Y up, Z south.

## Dependencies

- `@gmvjs/core` — plugin API

## Not done yet

- Doom 64: the sky (`SKYDEFS`), scrolling and animated textures, switches drawn over walls, mirrored textures, the original N64 / Doom 64 EX graphics formats (only the remaster's PNG);
- Hexen-format and UDMF levels; GL nodes and DeePBSP nodes — such a level is shown without floors and ceilings (ZDoom XNOD / ZNOD nodes are read); the rerelease `.kpf` archives
- The sky, animated flats and textures (`ANIMATED`, `SWITCHES`), light effects, moving sectors (doors and lifts are shown as in the map)
- Thing types of ID24 / DEHACKED (shown in the info as unknown), sprite rotations other than the front
- Full-screen graphics (menus, the status bar), sounds and music

## License

MIT
