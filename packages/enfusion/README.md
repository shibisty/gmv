# @gmvjs/enfusion — Enfusion (Arma Reforger)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Enfusion (Arma Reforger): `.pak` archives, `.xob` models, `.emat` materials, `.edds` textures, `.anm` animations, assembled `.et` prefabs (vehicles, characters, weapons), `.ent` worlds with terrain, roads, rivers and power lines.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/enfusion @gmvjs/codecs
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/enfusion jsr:@gmvjs/codecs
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { enfusionEngine } from '@gmvjs/enfusion';

const session = new ViewerSession(createRegistry([enfusionEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import reforger from '@gmvjs/enfusion/reforger';

const session = new ViewerSession(createRegistry([reforger.engine]), reforger.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/enfusion/reforger` | `reforger` | Arma Reforger (Enfusion) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `enfusion-xob` | Enfusion XOB (Arma Reforger) | `.xob` | 🟡 beta |
| `enfusion-world` | Enfusion: .ent world (terrain and objects) | `.ent` | 🟡 beta |
| `enfusion-et` | Enfusion: .et prefab (assembled vehicles, characters, weapons) | `.et` | 🟡 beta |

## Archives

- `enfusion-pak` — Enfusion PAK (Arma Reforger) (`.pak`)

## Textures

- `edds` — `.edds`

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/codecs` — LZ4

## Not done yet

- Forest and wall generators not saved into `.ent`/`.wst`
- Objects of very large worlds use lower LODs

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
