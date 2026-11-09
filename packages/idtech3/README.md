# @gmvjs/idtech3 — id Tech 3

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

id Tech 3: Quake III Arena — MD3 (per-frame vertex animation), pk3 archives (ZIP from the core). The frame code comes from [`@gmvjs/idtech2`](../idtech2/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/idtech3 @gmvjs/idtech2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/idtech3 jsr:@gmvjs/idtech2
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { idtech3Engine } from '@gmvjs/idtech3';

const session = new ViewerSession(createRegistry([idtech3Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import quake3 from '@gmvjs/idtech3/quake3';

const session = new ViewerSession(createRegistry([quake3.engine]), quake3.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/idtech3/quake3` | `quake3` | Quake III Arena — MD3 | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `idtech-md3` | Quake III MD3 | `.md3` | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/idtech2` — per-frame models (`@gmvjs/idtech2/frames`)

## Not done yet

- MD3 tags and player assembly
- `.shader` scripts
- MDC/MDS
- BSP maps

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
