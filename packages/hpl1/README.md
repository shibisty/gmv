# @gmvjs/hpl1 — HPL Engine 1

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

HPL Engine 1 (Frictional Games; Penumbra: Overture, Black Plague, Requiem): Collada levels (`maps/*.dae`) assembled natively — portal rooms, `_ref_` entities from `.ent` files, `.mat` materials; `.ent` entities; Collada 1.3 models (old Overture props that assimp fails on) natively; other Collada models through the assimp bridge.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/hpl1 @gmvjs/hpl2 @gmvjs/collada @gmvjs/assimp
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/hpl1 jsr:@gmvjs/hpl2 jsr:@gmvjs/collada jsr:@gmvjs/assimp
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { hpl1Engine } from '@gmvjs/hpl1';

const session = new ViewerSession(createRegistry([hpl1Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import penumbra from '@gmvjs/hpl1/penumbra';

const session = new ViewerSession(createRegistry([penumbra.engine]), penumbra.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/hpl1/penumbra` | `penumbra` | Penumbra: Overture / Black Plague / Requiem (HPL1) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `hpl1-dae` | HPL1 Collada: a level (nodes `_room…` / `_ref_…`) is assembled natively, Collada 1.3 models are read natively, other models go through assimp | `.dae` | 🟡 beta |
| `hpl1-ent` | HPL1 entity (`<ENTITY>`): its `GRAPHICS ModelFile` model with `SUBMESH MaterialFile` overrides | `.ent` | 🟡 beta |

Level node conventions (from `cMeshLoaderCollada`): `_room<N>` — a portal room, its children are level geometry; `_ref_<file>_<name>` — the entity `<file>.ent` placed at the node (old style `_ref_<name>_<file>` is tried too); other names starting with `_` are helpers (colliders, sounds, areas, billboards, particle systems, AI nodes) and are skipped. Materials: `<texture name>.mat` → its `Diffuse` texture; `Modulative` / `ModulativeX2` / `Additive` materials are hidden by default. Skinned props are drawn in the bind pose.

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/hpl2` — `.mat` / XML parsing and game file lookup shared by both HPL engines
- `@gmvjs/collada` — `parseCollada` (levels and entity models)
- `@gmvjs/assimp` — `loadWithAssimp`

## Not done yet

- Lights, billboards, particle systems of levels
- Skeletal animations of characters in levels (they come through assimp when the model is opened on its own)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
