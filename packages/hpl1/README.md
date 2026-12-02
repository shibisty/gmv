# @gmvjs/hpl1 — HPL Engine 1

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

HPL Engine 1 (Frictional Games; Penumbra: Overture, Black Plague, Requiem): Collada levels (`maps/*.dae`) assembled natively — portal rooms, `_ref_` entities from `.ent` files, `.mat` materials; `.ent` entities; characters with their skeleton, skin and the animation files listed by the `.ent`; animated props (doors, machines) with node animations; static Collada models (1.3 and 1.4) natively, assimp only as a fallback.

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
| `hpl1-dae` | HPL1 Collada: a level (nodes `_room…` / `_ref_…`) is assembled natively; a skinned model (`…_base.dae`) opens with its skeleton and the animations of its `.ent` (found in the same folder by `GRAPHICS ModelFile`, else the sibling `<prefix>_*.dae` files); an animation-only `.dae` is added to the open model; static models are read natively (assimp as a fallback) | `.dae` | 🟡 beta |
| `hpl1-ent` | HPL1 entity (`<ENTITY>`): its `GRAPHICS ModelFile` model with `SUBMESH MaterialFile` overrides | `.ent` | 🟡 beta |

Level node conventions (from `cMeshLoaderCollada`): `_room<N>` — a portal room, its children are level geometry; `_ref_<file>_<name>` — the entity `<file>.ent` placed at the node (old style `_ref_<name>_<file>` is tried too); other names starting with `_` are helpers (colliders, sounds, areas, billboards, particle systems, AI nodes) and are skipped. Materials: `<texture name>.mat` → its `Diffuse` texture; `Modulative` / `ModulativeX2` / `Additive` materials are hidden by default. Skinned props are drawn in the bind pose.

Characters (`cMeshLoaderCollada::LoadAnimation`): the scene nodes are the skeleton, skin joints are addressed by node id, `INV_BIND_MATRIX` gives the bone offsets; `<ANIMATIONS><Animation File Name Speed/>` of the `.ent` lists separate Collada files with `library_animations` (channels `Hips/translate`, `Spine/rotateX.ANGLE`…). Keys are linear (Bézier tangents are ignored, as in the engine); bones without keys take the animation file's node pose; `Speed` scales the playback.

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/hpl2` — `.mat` / XML parsing and game file lookup shared by both HPL engines
- `@gmvjs/collada` — `parseCollada` (levels and entity models), `parseColladaRig` and `colladaMotion` (characters)
- `@gmvjs/assimp` — `loadWithAssimp`

## Not done yet

- Lights, billboards, particle systems of levels
- Characters inside levels are drawn in the bind pose (levels place them statically); `ModelOffset_Rot/Pos` of the `.ent` is not applied

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
