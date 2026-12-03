# @gmvjs/kex — KEX Engine (Nightdive): Doom 64, Quake, Quake II, DOOM + DOOM II remasters

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

The KEX Engine by Nightdive Studios runs the remasters of id Software games: **Doom 64** (2020), **Quake** (2021), **Quake II** (2023) and **DOOM + DOOM II** (2024, with No Rest for the Living, the Master Levels, SIGIL, Legacy of Rust). Their game data keeps the formats of the original engines, so levels and models are read by [`@gmvjs/idtech1`](../idtech1/README.md) (Doom WAD, Doom 64) and [`@gmvjs/idtech2`](../idtech2/README.md) (Quake BSP / MDL, Quake II BSP / MD2, the rerelease MD5 models). This package gathers them under the KEX name, one subpath per remaster, and reads KEX's own archive, `.kpf`.

An engine plugin for [`@gmvjs/core`](../core/README.md). Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/kex
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/kex
```

## Usage

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import doom64 from '@gmvjs/kex/doom64';

const session = new ViewerSession(createRegistry(doom64.engines), doom64.preset.id); // Doom 64 levels + .kpf
const folder = session.addFolder(gameFolderFiles); // the Doom 64 folder: DOOM64.WAD, Doom64.kpf…
await session.openFolderArchives(folder);          // DOOM64.WAD opens as an archive: maps/map01.doommap…
```

## Remasters (subpaths)

| Import | Preset | Remaster | Read by | Status |
|---|---|---|---|---|
| `@gmvjs/kex/doom64` | `doom64` | Doom 64 (2020) | `@gmvjs/idtech1` — levels with coloured light, PNG textures and sprites | 🟡 beta |
| `@gmvjs/kex/doom` | `doom` | DOOM + DOOM II (2024): DOOM / The Ultimate Doom, SIGIL | `@gmvjs/idtech1` — WAD levels | 🟡 beta |
| `@gmvjs/kex/doom2` | `doom2` | DOOM + DOOM II (2024): DOOM II, Final Doom, No Rest for the Living, the Master Levels, Legacy of Rust | `@gmvjs/idtech1` — WAD levels | 🟡 beta |
| `@gmvjs/kex/quake` | `quake` | Quake (2021) | `@gmvjs/idtech2` — BSP2 maps with `.lit`, MDL, rerelease MD5 | 🟡 beta |
| `@gmvjs/kex/quake2` | `quake2` | Quake II (2023) | `@gmvjs/idtech2` — QBSP maps, MD2, rerelease MD5 | 🟡 beta |

Each subpath exports `engine` and `preset` (the same as the original engine's subpath, e.g. `@gmvjs/idtech1/doom64`) and `engines` — the preset's engine together with KEX, for `createRegistry`.

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `kex-kpf` (archive) | KEX package: a ZIP with interface graphics, shaders, localization, fonts | `.kpf` | 🟡 beta |

- A `.kpf` is not opened from the "Game folder" by itself: next to the game's PAK / WAD it would only shadow their files. Open it as an archive.

## Dependencies

- `@gmvjs/core` — plugin API, ZIP
- `@gmvjs/idtech1` — Doom, Doom 64
- `@gmvjs/idtech2` — Quake, Quake II

## Not done yet

- Anything of KEX's own beyond `.kpf`: its shaders (`.shader`), `.kfont` fonts, gamepad vibration (`.bnvib`)
- Quake 64 and other Nightdive remasters outside id Tech

## License

MIT
