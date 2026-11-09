# @gmvjs/spintires — Spintires / MudRunner

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Spintires / MudRunner / SnowRunner: the `CombineXMesh` mesh cache, `.pct` textures, whole trucks from `classes/trucks/*.xml` with wheels and add-ons.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/spintires
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/spintires
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { spintiresEngine } from '@gmvjs/spintires';

const session = new ViewerSession(createRegistry([spintiresEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import snowrunner from '@gmvjs/spintires/snowrunner';

const session = new ViewerSession(createRegistry([snowrunner.engine]), snowrunner.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/spintires/snowrunner` | `snowrunner` | SnowRunner / Expeditions | 🟡 beta | — |
| `@gmvjs/spintires/mudrunner` | `mudrunner` | MudRunner / Spintires | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `spintires-meshcache` | MudRunner / Spintires MeshCache (CombineXMesh) | `.xmesh` | 🟡 beta |
| `spintires-truck` | MudRunner: truck from classes/trucks/*.xml (body + wheels + add-ons) | by path `/(^|\/)classes\/trucks\/[^/]+\.xml$/` | 🟡 beta |

## Textures

- `pct` — `.pct`

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Mirrored right wheels
- Add-on variants

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
