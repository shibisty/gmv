# @gmvjs/renderware-v3 — RenderWare 3

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

RenderWare 3.x (GTA III / Vice City / San Andreas): DFF models with skinning (SA), TXD texture dictionaries, IMG v1 (`.img` + `.dir`) and v2 archives.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/renderware-v3
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/renderware-v3
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { renderwareV3Engine } from '@gmvjs/renderware-v3';

const session = new ViewerSession(createRegistry([renderwareV3Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import gta3 from '@gmvjs/renderware-v3/gta3';

const session = new ViewerSession(createRegistry([gta3.engine]), gta3.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/renderware-v3/gta3` | `gta3` | Grand Theft Auto III | 🟡 beta | — |
| `@gmvjs/renderware-v3/gtavc` | `gtavc` | Grand Theft Auto: Vice City | 🟡 beta | — |
| `@gmvjs/renderware-v3/gtasa` | `gtasa` | Grand Theft Auto: San Andreas | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `rw-dff` | RenderWare DFF | `.dff` | 🟡 beta |

## Archives

- `img` — GTA IMG (v1 .img + .dir, v2 VER2) (`.img`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- IFP animations
- IPL/IDE/COL placement
- Console versions

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
