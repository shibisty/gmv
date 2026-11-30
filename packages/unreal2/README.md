# @gmvjs/unreal2 — Unreal Engine 2

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Unreal Engine 1–2: natively, packages of Unreal / Unreal Gold and Unreal Tournament (UT99) (versions 60–69: `.u` with vertex-animated LodMesh, `.utx`, `.unr` maps with BSP), Lineage II (Lineage2Ver111/121 encryption), Unreal Tournament 2004 and Unreal II: The Awakening (`.usx`, `.utx`, `.ukx`; maps `.unr`, `.ut2`, `.un2` with level BSP, terrain and static meshes) and Unreal II Golem models (`.gem`: characters and creatures with skeletons and animations). Any UE2 game via ActorX PSK/PSKX/PSA export. The PSK bridge (`pskFormat`, `@gmvjs/unreal2/psk`) is also used by the `@gmvjs/unreal1`, `unreal3`, `unreal4`, `unreal5` packages.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/unreal2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/unreal2
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { unreal2Engine } from '@gmvjs/unreal2';

const session = new ViewerSession(createRegistry([unreal2Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import lineage2 from '@gmvjs/unreal2/lineage2';

const session = new ViewerSession(createRegistry([lineage2.engine]), lineage2.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/unreal2/lineage2` | `lineage2` | Lineage II (Unreal Engine 2) — static meshes, characters and monsters | 🟡 beta | — |
| `@gmvjs/unreal2/ut2004` | `ut2004` | Unreal Tournament 2004 — characters, weapons, vehicles, static meshes and maps | 🟡 beta | — |
| `@gmvjs/unreal2/unreal2-awakening` | `unreal2-awakening` | Unreal II: The Awakening — characters, creatures, weapons, static meshes, maps | 🟡 beta | Golem `.gem` models; weapons, turrets and ships assembled from blueprints (StaticMesh parts on bones, first-person hands) |
| `@gmvjs/unreal2/splinter-cell` | `splinter-cell` | Splinter Cell (Unreal Engine 2) — characters, animations, static meshes and maps | 🟡 beta | Package v100/17: own StaticMesh, SkeletalMesh, compressed animation and BSP layouts |
| `@gmvjs/unreal2/splinter-cell-ct` | `splinter-cell-ct` | Splinter Cell: Chaos Theory (Unreal Engine 2.5) — characters, animations, static meshes and maps (single player and Versus) | 🟡 beta | Packages from `System/dynamic-pc.umd`; Versus packages v175 (encrypted names, zlib `.sdc` / `.utc`) |
| `@gmvjs/unreal2/splinter-cell-da` | `splinter-cell-da` | Splinter Cell: Double Agent (Unreal Engine 2.5) — the single-player campaign (levels, characters with animations) and multiplayer | 🟡 beta | Single player: linear load streams `.ulnc` / `.tlnc` / `Common.lin` / `CommonTex.lin` with their `.hlnc` / `.hln` logs — the read pieces of the original packages are put back at their offsets and pooled by file over all opened streams (v100, licensee 131–167); multiplayer: `SCDA-Online/Packages` v174–275 |
| `@gmvjs/unreal2/splinter-cell-conviction` | `splinter-cell-conviction` | Splinter Cell: Conviction (Ubisoft LEAD, Unreal Engine 2.5) — characters, animations, static meshes and maps | 🟡 beta | EPCK `.umd` containers (Xbox 360 LZX pages, sparse packages assembled from all opened containers); LeadMesh geometry; textures from the levels' `.ass` through LeadMaterial; maps of static-mesh actors; characters with animations from `data/AnimationsBundle` (`Animations.bundle` + `.bundleDebugInfo`, packed 32-bit bone rotations); NPCs assembled from parts by the LegoPreset objects of `animations/legopresets/*.ulx`, also placed on the maps |
| `@gmvjs/unreal2/splinter-cell-blacklist` | `splinter-cell-blacklist` | Splinter Cell: Blacklist (Ubisoft LEAD, Unreal Engine 2.5) — static meshes, characters with animations and maps | 🟡 beta | EPCK `.umd` containers as in Conviction, without the XOR; packages v102 (licensee 100–116: one more u32 in the export table, a u32 before every name from 115); LeadMesh geometry and textures in the level's `.ass` (version 7: absolute offsets), the resource id being the CRC-32 (MSB first) of the object path `package.group.name`; maps of static-mesh actors; characters, gear parts and weapons (SkeletalMesh, bone records version 7–9, uncompressed `PEC-*.umd` containers) with animations (`AnimationsBundle` clips packed with LZX, head version 0x108 with five bone masks, named by folder and hash) |
| `@gmvjs/unreal2/unreal-gold` | `unreal-gold` | Unreal Gold (Unreal Engine 1) — monsters, weapons, items, maps | 🟡 beta | — |
| `@gmvjs/unreal2/ut99` | `ut99` | Unreal Tournament (UT99, Unreal Engine 1) — characters, weapons, maps | 🟡 beta | — |
| `@gmvjs/unreal2/ue2` | `ue2` | Unreal Engine 2 (UT2004, Splinter Cell, Postal 2…) — PSK/PSA export | 🔌 bridge (via export) | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `ue2-staticmesh` | Unreal Engine 2: StaticMesh (from a .usx package) | `.ue2sm` | 🟡 beta |
| `ue2-map` | Unreal Engine 2: map (level BSP, terrain and StaticMesh) | `.unr`, `.ut2`, `.un2`, `.scl` | 🟡 beta |
| `ue2-skeletalmesh` | Unreal Engine 2: SkeletalMesh with animations (from a .ukx package) | `.ue2skm` | 🟡 beta |
| `ue1-lodmesh` | Unreal Engine 1 LodMesh / Mesh and UE2 VertMesh with vertex animation (from a .u package) | `.ue1lm` | 🟡 beta |
| `golem-gem` | Unreal II: Golem models (characters, creatures; skeleton, animations, shared Biped animations) | `.gem` + `.dds`/`.tga` skins | 🟡 beta |
| `unreal2-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + `.psa` animations | 🔌 bridge (via export) |

## Archives

- `ue2` — Unreal Engine 1–2 packages (.usx, .utx, .ukx, .u; Lineage II with decryption) (`.usx`, `.utx`, `.ukx`, `.u`)
- `scda-lnc` — Splinter Cell: Double Agent single-player streams (`.ulnc`, `.tlnc`, `.lin` + `.hlnc` / `.hln`). The game recorded its file reads per level; the stream replays them: every primitive read is a value followed by a check byte (`X` in levels, `K` in textures), a file record carries the file size and the path (a 512-byte UTF-16 buffer), and a bulk read is `[u32 start][u32 end]` followed by `end − start` bytes of the file (memory images between `0xDEADF00F` markers are skipped). The log is the same stream with every bulk read replaced by its position in the stream, which is how the bulk data is found without knowing its sizes. Rebuilt packages: maps (`Maps/*.unr`, listed as entries), static meshes, textures and characters; a package with the same name and size in several streams is read through all of them, and of several builds under one name the most complete one is referenced.

## Textures

- `ue2-texture` — `.utex`

## For other packages

- `pskFormat(engineId)` — the ActorX PSK/PSKX (+ PSA) format with id `<engine>-psk`; `pskUi` is the bridge preset UI.
- `@gmvjs/unreal2/psk` — `loadPsk(buf)`.

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Lineage II map BSP (the sky zone), lights and emitters
- Splinter Cell: Double Agent single player: facial animation sets, sounds, lip-sync; the memory images in the streams
- RSA of late chronicles (`Ver41x`)
- Player character body assembly
- Other UE2 games natively (Splinter Cell, Postal 2…)
- UE1 map actors (decorations, pickups as meshes), UE1 skins assigned by class defaults (MultiSkins), animated procedural textures (fire, water are stills); Golem particle attachments (muzzle flashes), ragdolls and lip-sync curves

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
