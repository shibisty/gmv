# @gmvjs/rage — RAGE (GTA V)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

RAGE (GTA V, mods): `.ydr`, `.ydd`, `.yft`, `.ytd` dictionaries (DXT, BC4/5, BC7), pedestrians assembled from components.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/rage
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/rage
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { rageEngine } from '@gmvjs/rage';

const session = new ViewerSession(createRegistry([rageEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import gta5 from '@gmvjs/rage/gta5';

const session = new ViewerSession(createRegistry([gta5.engine]), gta5.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/rage/gta5` | `gta5` | GTA V (mods: ydr/ydd/yft/ytd) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `rage-ydr` | GTA V drawable (.ydr) | `.ydr` | 🟡 beta |
| `rage-ydd` | GTA V drawable dictionary (.ydd: clothing, character parts) | `.ydd` | 🟡 beta |
| `rage-yft` | GTA V fragment (.yft: vehicles, characters) | `.yft` | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- RPF archives (AES; keys must come from the user)
- Vehicles assembled from `.yft` parts
- GTA IV, RDR

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
