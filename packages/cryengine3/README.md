# @gmvjs/cryengine3 — CryEngine 3/5

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

CryEngine 3/5 (Crysis 2/3, Hunt: Showdown, Kingdom Come: Deliverance…): static `.cgf/.cga/.skin` (CrCh) with `.mtl` materials; the rest (Star Citizen `#ivo`, older games) through a bridge via Cryengine Converter (Collada, the `assimp` format).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/cryengine3 @gmvjs/cryengine1
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/cryengine3 jsr:@gmvjs/cryengine1
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { cryengine3Engine } from '@gmvjs/cryengine3';

const session = new ViewerSession(createRegistry([cryengine3Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import cgf from '@gmvjs/cryengine3/cgf';

const session = new ViewerSession(createRegistry([cgf.engine]), cgf.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/cryengine3/cgf` | `cryengine` | CryEngine 3/5 (Crysis 2/3, Hunt, KCD…) — .cgf/.cga/.skin, static | 🟡 beta | — |
| `@gmvjs/cryengine3/dae` | `cryengine-dae` | CryEngine (Far Cry 1, Crysis, MWO, ArcheAge, Star Citizen…) — via Cryengine Converter (Collada) | 🔌 bridge (via export) | the `assimp` format from `@gmvjs/assimp` |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `cry3-cgf` | CryEngine 3+ CGF/CGA/SKIN (CrCh) | `.cgf`, `.cga`, `.skin`, `.cgam`, `.skinm` | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/cryengine1` — the `.mtl` material resolver
- `@gmvjs/assimp` (peer, optional) — the `assimp` format for `dae`

## Not done yet

- `.chr` skeletons, animations
- Native `#ivo` (Star Citizen)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
