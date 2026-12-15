# @gmvjs/xray-v2 — X-Ray Engine 2.0 (S.T.A.L.K.E.R. 2 prototype, 2011)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

X-Ray Engine 2.0 by GSC Game World — the engine of the cancelled S.T.A.L.K.E.R. 2 (2011 prototype): `*.model` / `*.skinned_model` models (vfs snapshots), materials from the Lua-table sources with `__super_tables` inheritance, `.tga` textures, `.skeleton` hierarchies with `bind_pose`, levels — editor projects `project.xprj` with composites from the library and terrain `.terr`.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats and the game preset. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/xray-v2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/xray-v2
```

## Usage

The whole engine:

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { xrayV2Engine } from '@gmvjs/xray-v2';

const session = new ViewerSession(createRegistry([xrayV2Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import stalker2 from '@gmvjs/xray-v2/stalker2-2011';

const session = new ViewerSession(createRegistry([stalker2.engine]), stalker2.preset.id);
```

Open the `xr2-dsgn/resources` folder as the game folder: models are `exported/models/…`, materials are read from `sources/models/…/settings`, `sources/material_instances` and `sources/materials`, textures from `sources/textures/*.tga`, skeletons from `exported/animations/skeletons`, levels are `sources/projects/…/project.xprj`.

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/xray-v2/stalker2-2011` | `stalker2-2011` | S.T.A.L.K.E.R. 2 (2011 prototype, X-Ray 2.0) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `xray2-model` | X-Ray 2.0: model | `.model`, `.skinned_model` | 🟡 beta |
| `xray2-level` | X-Ray 2.0: level — an editor project (models, composites, terrain cells 64×64 m) | `.xprj` (+ `terrain/*.terr`) | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, folder archives, TGA, geometry

## Not done yet

- `.clip` animations (`exported/animations/single`)
- SpeedTree trees (`.srt`/`.spm`) — markers only; lights, decals, wires, particles
- Terrain texture blending (each triangle takes its dominant texture)
- Collision meshes (`collision/`, `hq_collision/`) are not shown

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
