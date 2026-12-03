# @gmvjs/wolf3d — Wolfenstein 3D, Spear of Destiny

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Wolfenstein 3D (1992) and Spear of Destiny (DOS versions): every level as a 3D model with its wall textures, doors, items, enemies and bosses, and the whole `VSWAP` (walls and sprites) as a sheet.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/wolf3d
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/wolf3d
```

## Usage

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import wolf3d from '@gmvjs/wolf3d/wolf3d';

const session = new ViewerSession(createRegistry([wolf3d.engine]), wolf3d.preset.id);
const folder = session.addFolder(gameFolderFiles); // the folder with GAMEMAPS.WL6, MAPHEAD.WL6, VSWAP.WL6 and WOLF3D.EXE
await session.openFolderArchives(folder);          // GAMEMAPS opens as an archive of levels
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/wolf3d/wolf3d` | `wolf3d` | Wolfenstein 3D (DOS, `.wl6` / `.wl1`) | 🟡 beta | checked on the full version (`.wl6`) |
| `@gmvjs/wolf3d/sod` | `sod` | Spear of Destiny (DOS, `.sod` / `.sdm`, mission packs `.sd2` / `.sd3`) | 🟡 beta | checked on the full version (`.sod`) |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `wolf3d-gamemaps` (archive) | levels of `GAMEMAPS` with `MAPHEAD`, `VSWAP` and the palette from the game's executable | `gamemaps.*` | 🟡 beta |
| `wolf3d-map` | a level: walls, doors, floor, ceiling (hidden), items and enemies of all skill levels | `.w3dmap` (virtual, inside the archive) | 🟡 beta |
| `wolf3d-vswap` | wall textures and sprites as a sheet | `vswap.*` | 🟡 beta |

- **Levels:** `MAPHEAD` (RLEW tag, 100 offsets) points to map headers in `GAMEMAPS`; each of the three planes is Carmack-compressed (near / far copies), then RLEW-compressed. Plane 0 — walls (1–89), doors (90–101), floor areas; plane 1 — player start, items (23–74), pushwalls (98), enemies by skill level.
- **Walls:** a tile uses two `VSWAP` pages — light on the north / south faces, dark on the east / west faces; faces next to doors use the door frame pages. Doors stand in the middle of their cell (normal, locked, elevator).
- **Sprites:** `t_compshape` column posts, palette index from the page, transparent elsewhere. Items and enemies stand as two crossed quads (in the game they always face the camera).
- **Palette:** read at runtime from `WOLF3D.EXE` / `SPEAR.EXE` (unpacked from LZEXE 0.91 when needed) — game data and assets are not bundled with the package. Without the executable the textures are shown in grey.
- **Units:** one map cell is 1 unit, walls are 1 unit high; Y is up.

## Dependencies

- `@gmvjs/core` — plugin API

## Not done yet

- Shareware / early versions with different sprite numbering (1.0–1.1), Wolf3D mods with their own executables
- `VGAGRAPH` pictures (menus, the status bar), `AUDIOT` sounds and music, digitized sounds in `VSWAP`
- Ceiling colours of the mission packs, doors opening, pushwalls shown in their moved state

## License

MIT
