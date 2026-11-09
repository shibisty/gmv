# @gmvjs/idtech2 — id Tech 2

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

id Tech 2: Quake (MDL with a skin and the `gfx/palette.lmp` palette) and Quake II (MD2, PCX skins), PAK archives. Per-frame vertex animation; the shared frame code (`@gmvjs/idtech2/frames`) is also used by Quake III ([`@gmvjs/idtech3`](../idtech3/README.md)).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/idtech2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/idtech2
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { idtech2Engine } from '@gmvjs/idtech2';

const session = new ViewerSession(createRegistry([idtech2Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import quake from '@gmvjs/idtech2/quake';

const session = new ViewerSession(createRegistry([quake.engine]), quake.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/idtech2/quake` | `quake` | Quake (id Tech 2) — MDL | 🟡 beta | — |
| `@gmvjs/idtech2/quake2` | `quake2` | Quake II — MD2 | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `idtech-mdl` | Quake MDL | `.mdl` | 🟡 beta |
| `idtech-md2` | Quake II MD2 | `.md2` | 🟡 beta |

## Archives

- `pak` — Quake PAK (`.pak`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- BSP maps

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
