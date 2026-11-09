# @gmvjs/gamebryo — Gamebryo (Bethesda)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Gamebryo (Bethesda; Fallout 3, New Vegas): NIF 20.2.0.7 with skinning, `skeleton.nif` lookup, `.kf` animations (including B-splines), BSA v103–105 archives (zlib, LZ4). Skyrim LE/SE is Creation Engine 1, [`@gmvjs/creation1`](../creation1/README.md): it takes NIF/KF/BSA parsing from here.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/gamebryo @gmvjs/codecs
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/gamebryo jsr:@gmvjs/codecs
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { gamebryoEngine } from '@gmvjs/gamebryo';

const session = new ViewerSession(createRegistry([gamebryoEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import fnv from '@gmvjs/gamebryo/fnv';

const session = new ViewerSession(createRegistry([fnv.engine]), fnv.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/gamebryo/fo3` | `fo3` | Fallout 3 | ✅ stable | — |
| `@gmvjs/gamebryo/fnv` | `fnv` | Fallout: New Vegas | ✅ stable | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `gamebryo-nif` | NetImmerse/Gamebryo NIF | `.nif` + `.kf` animations | ✅ stable |

## Archives

- `bsa` — Bethesda BSA (v103–105) (`.bsa`)

## For other packages

- `nifBsver(head)`, `isNif(head)`, `bsaVersion(head)` — versions from headers (for `sniff`).
- `@gmvjs/gamebryo/load` — `loadNif(file, ctx)`: NIF → model with a matching `skeleton.nif`.
- `@gmvjs/gamebryo/bsa` — `openBsa(file)`.

`gamebryo-nif` hands Skyrim and newer NIFs (bsver ≥ 83) to the `creation-nif` format (confidence 0.5 versus 1), and without `@gmvjs/creation1` reads them itself.

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/codecs` — LZ4

## Not done yet

- Oblivion/Morrowind (NIF before 20.2.0.7)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
