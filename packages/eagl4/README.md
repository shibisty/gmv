# @gmvjs/eagl4 — EAGL 4 (EA, Black Box): Need for Speed World

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

EAGL 4 (Electronic Arts, Black Box; Need for Speed World): `GEOMETRY.bin` cars with paint, vinyls and rims, the `TRACKS/*.BUN` city; JDLZ and EA HUFF decompressors. NFS III / High Stakes: [`@gmvjs/fce`](../fce/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/eagl4
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/eagl4
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { eagl4Engine } from '@gmvjs/eagl4';

const session = new ViewerSession(createRegistry([eagl4Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import nfsw from '@gmvjs/eagl4/nfsw';

const session = new ViewerSession(createRegistry([nfsw.engine]), nfsw.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/eagl4/nfsw` | `nfsworld` | Need for Speed: World (Black Box) — cars and the city | 🟡 beta | Black Box containers, JDLZ/EA HUFF |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `nfsw-car` | NFS World: car (CARS/<car>/GEOMETRY.bin) | `.bin` | 🟡 beta |
| `nfsw-track` | NFS World: track (TRACKS/L5RA.BUN is the whole city, STREAML5RA_<N>.BUN a section) | `.bun` | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- NFS Underground – Carbon (the same Black Box containers)
- NFS World: stock rims, free vinyl placement, license plate text

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
