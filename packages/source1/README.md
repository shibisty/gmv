# @gmvjs/source1 — Source 1 (Valve, Troika)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Source 1 (Valve) and Troika Source (VTMB): Source MDL v44–49 + VVD + VTX, VPK, VTF/VMT; VTMB: MDL v2531 with skeletons, animations, layers and sequence blending, `.tth/.ttz` textures, BSP v17 maps (bump lightmaps, displacements, 3D sky, water and glass). GoldSrc is [`@gmvjs/goldsrc`](../goldsrc/README.md), Source 2 is [`@gmvjs/source2`](../source2/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/source1
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/source1
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { source1Engine } from '@gmvjs/source1';

const session = new ViewerSession(createRegistry([source1Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import hl2 from '@gmvjs/source1/hl2';

const session = new ViewerSession(createRegistry([hl2.engine]), hl2.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/source1/hl2` | `source` | Source: HL2, CS:S, TF2, GMod, L4D, Portal, CS:GO… | 🟡 beta | `vpk.ts` |
| `@gmvjs/source1/vtmb` | `vtmb` | Vampire: The Masquerade – Bloodlines (Troika Source) | 🟡 beta | `vpkTroika.ts`, `tth.ts`, `vtmbanim.ts`, `bsp.ts`; BSP v17; the v19–21 layout exists but is untested |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `source-mdl` | Source MDL (v44–49, VTMB v2531) | `.mdl` | 🟡 beta |
| `source-bsp` | Source BSP (VTMB v17; v19–21 untested) | `.bsp` | 🟡 beta |

## Archives

- `vpk` — Valve VPK v1/v2 (`.vpk`)
- `vpk-troika` — VPK Troika (Vampire: The Masquerade – Bloodlines, packNNN.vpk) (`.vpk`)

## Textures

- `vtf` — `.vtf`

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Source v44–49 skeletons and animations
- BSP maps of HL2-era games (v19–21 untested), MDL v53+
- VTMB: facial expressions (the vertex offset encoding is not decoded)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
