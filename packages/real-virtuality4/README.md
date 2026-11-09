# @gmvjs/real-virtuality4 — Real Virtuality 4 (Arma 3)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Real Virtuality 4 (Bohemia Interactive; Arma 3): PBO archives, P3D ODOL v68+ models, PAA/PAC textures, rapified `config.bin`; soldiers, uniforms and weapons from config classes. The parsers come from [`@gmvjs/real-virtuality3`](../real-virtuality3/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/real-virtuality4 @gmvjs/real-virtuality3
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/real-virtuality4 jsr:@gmvjs/real-virtuality3
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { realVirtuality4Engine } from '@gmvjs/real-virtuality4';

const session = new ViewerSession(createRegistry([realVirtuality4Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import arma3 from '@gmvjs/real-virtuality4/arma3';

const session = new ViewerSession(createRegistry([arma3.engine]), arma3.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/real-virtuality4/arma3` | `arma3` | Arma 3 | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `rv4-p3d` | Arma 3 P3D (ODOL v68+) | `.p3d` | 🟡 beta |
| `rv4-class` | Arma 3: class from config.bin (model + camouflage + gear) | `.armacfg` | 🟡 beta |

## Archives

- `rv4-pbo` — PBO (Arma 3) (`.pbo`)

## Textures

- `rv4-paa` — `.paa`, `.pac`

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/real-virtuality3` — P3D, PBO, PAA and config.bin parsers

## Not done yet

- MLOD
- `.rtm` animations
- Enfusion (DayZ SA, Arma Reforger): the `@gmvjs/enfusion` package

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
