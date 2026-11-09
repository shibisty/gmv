# @gmvjs/cryengine1 — CryEngine 1

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

CryEngine 1 (Far Cry): "CryTek" `.cgf`/`.cga` with hierarchy, multi-materials, characters and `.cal/.caf` animations, `.cry` + `level.pak` levels, `.mtl` materials (the `resolveCryMtl` resolver is shared with [`@gmvjs/cryengine3`](../cryengine3/README.md)).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/cryengine1
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/cryengine1
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { cryengine1Engine } from '@gmvjs/cryengine1';

const session = new ViewerSession(createRegistry([cryengine1Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import farcry from '@gmvjs/cryengine1/farcry';

const session = new ViewerSession(createRegistry([farcry.engine]), farcry.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/cryengine1/farcry` | `farcry` | Far Cry (CryEngine 1) — .cgf, .cga, characters and animations | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `cry1-level` | Far Cry: level (editor .cry + level.pak) | `.cry` | 🟡 beta |
| `cry1-cgf` | CryEngine 1 CGF/CGA (CryTek — Far Cry) | `.cgf`, `.cga` + `.caf` animations | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Detail textures and terrain layers, lightmaps, sky and fog, facial animation, physics
- CryEngine 2 (Crysis 1)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
