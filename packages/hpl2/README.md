# @gmvjs/hpl2 — HPL Engine 2

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

HPL Engine 2 (Frictional Games; Amnesia: The Dark Descent, A Machine for Pigs): binary `.msh` meshes with skeletons and `.anm` animations, `.map` levels (static objects, entities, planes, decals), `.ent` entities, `.mat` materials; Collada `.dae` through the assimp bridge.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/hpl2 @gmvjs/collada @gmvjs/assimp
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/hpl2 jsr:@gmvjs/collada jsr:@gmvjs/assimp
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { hpl2Engine } from '@gmvjs/hpl2';

const session = new ViewerSession(createRegistry([hpl2Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import amfp from '@gmvjs/hpl2/amfp';

const session = new ViewerSession(createRegistry([amfp.engine]), amfp.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/hpl2/amnesia` | `amnesia` | Amnesia: The Dark Descent (HPL2) | 🟡 beta | — |
| `@gmvjs/hpl2/amfp` | `amfp` | Amnesia: A Machine for Pigs (HPL2) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `hpl2-msh` | HPL2 mesh: submeshes, skeleton (up to 4 bones per vertex), embedded animations; `.anm` from the model folder (`animations/`). An empty `.msh` stub (A Machine for Pigs ships 700 of them next to entities whose `<Mesh Filename>` points elsewhere) shows the model of the `.ent` with the same name. An `.ent` whose `<Mesh Filename>` is an `.fbx` without a compiled `.msh` (some AMFP characters) is read from the FBX through assimp. | `.msh` (+ `.anm`) | 🟡 beta |
| `hpl2-map` | HPL2 level: static objects and entities (`.msh` next to the `.dae`, otherwise static Collada), plane primitives, decals | `.map` | 🟡 beta |
| `hpl2-ent` | HPL2 entity: its mesh (`ModelData > Mesh`) with skeleton and animations | `.ent` | 🟡 beta |
| `hpl2-dae` | HPL2 Collada (.dae) + .mat | `.dae` | 🟡 beta |

Format notes:

- `.msh` (version 7, from `MeshLoaderMSH.cpp`): row-major matrices with the translation in the last column; bones depth-first; animation keys are applied on top of the bind pose (rotation = bind · q, translation = bind + t), as `cAnimationTrack::ApplyToNode` + `cNode3D::UpdateMatrix` do.
- `.map`: object transform = T(WorldPos) · Rz · Ry · Rx · S (`eEulerRotationOrder_XYZ`); planes follow `cMeshCreator::CreatePlane`; decal vertices are already in world space.
- `.mat`: `Diffuse` / `NMap` relative to the `.mat` folder; decals and translucent materials with `Add` / `Mul` blending (no blend modes in the viewer) are hidden by default, alpha-blended ones are alpha-tested.
- Files are looked up by the path from the map/entity, otherwise by name anywhere in the "Game folder" (as the engine's resource folders do).

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/collada` — `parseCollada` (static Collada fallback for maps)
- `@gmvjs/assimp` — `loadWithAssimp`

## Not done yet

- Lights, billboards, particle systems and fog of levels
- Additive / multiplicative blending (such materials are hidden)
- Static-mesh node animations (submeshes moved by animations without a skeleton)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
