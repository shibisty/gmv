# @gmvjs/real-virtuality3 — Real Virtuality 3 (Arma 2)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Real Virtuality 3 (Bohemia Interactive; Arma 2, Operation Arrowhead, DayZ Mod): PBO archives, P3D ODOL models (up to v67), PAA/PAC textures, rapified `config.bin`; soldiers, uniforms and weapons are assembled from config classes. Arma 3 is [`@gmvjs/real-virtuality4`](../real-virtuality4/README.md), which takes its parsers from here.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/real-virtuality3 @gmvjs/codecs
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/real-virtuality3 jsr:@gmvjs/codecs
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { realVirtuality3Engine } from '@gmvjs/real-virtuality3';

const session = new ViewerSession(createRegistry([realVirtuality3Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import arma2 from '@gmvjs/real-virtuality3/arma2';

const session = new ViewerSession(createRegistry([arma2.engine]), arma2.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/real-virtuality3/arma2` | `arma2` | Arma 2 / Operation Arrowhead / DayZ Mod | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `rv3-p3d` | Arma 2 P3D (ODOL) | `.p3d` | 🟡 beta |
| `rv3-class` | Arma 2: class from config.bin (model + camouflage + gear) | `.armacfg` | 🟡 beta |

## Archives

- `pbo` — PBO (Arma, DayZ) (`.pbo`)

## Textures

- `paa` — `.paa`, `.pac`

## For other packages

- `odolVersion(head)`, `ODOL_RV4` — the P3D version for `sniff`.
- `@gmvjs/real-virtuality3/load` (`loadP3d`, `loadClass`), `@gmvjs/real-virtuality3/pbo` (`openPbo`), `@gmvjs/real-virtuality3/paa` (`decodePaa`).

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/codecs` — LZO

## Not done yet

- MLOD
- `.rtm` animations

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
