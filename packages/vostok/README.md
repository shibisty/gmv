# @gmvjs/vostok — Vostok Engine (Survarium)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Vostok Engine (Survarium): `resources.NN.db` archives with updates, `*.model`/`*.skinned_model` models, materials, `.b-spline` skeletons and animations, assembled `.outfit` characters, `.vlevel` levels with grass and objects.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/vostok
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/vostok
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { vostokEngine } from '@gmvjs/vostok';

const session = new ViewerSession(createRegistry([vostokEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import survarium from '@gmvjs/vostok/survarium';

const session = new ViewerSession(createRegistry([survarium.engine]), survarium.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/vostok/survarium` | `survarium` | Survarium (2015) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `vostok-model` | Survarium: model (a *.model / *.skinned_model folder), character outfit (*.outfit), level (*.vlevel) | `.model`, `.skinned_model`, `.outfit`, `.vlevel` | 🟡 beta |

## Archives

- `vostok-db` — Survarium: resources.NN.db archives (`.db`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Particles and dynamic lights (markers only), decals
- Vertex normals from the file (the packing is not determined)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
