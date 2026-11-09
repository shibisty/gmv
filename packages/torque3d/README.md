# @gmvjs/torque3d — Torque3D (BeamNG)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Torque3D, the BeamNG.drive engine: `.pc` configurations → jbeam slots → flexbodies from `.dae` with materials and paint.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/torque3d @gmvjs/collada
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/torque3d jsr:@gmvjs/collada
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { torque3dEngine } from '@gmvjs/torque3d';

const session = new ViewerSession(createRegistry([torque3dEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import beamng from '@gmvjs/torque3d/beamng';

const session = new ViewerSession(createRegistry([beamng.engine]), beamng.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/torque3d/beamng` | `beamng` | BeamNG.drive | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `torque3d-pc` | BeamNG: vehicle configuration (.pc) | `.pc` | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/collada` — `.dae` parsing (flexbody)

## Not done yet

- Other Torque3D games (DTS/DIF)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
