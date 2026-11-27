# @gmvjs/atmosfear — AtmosFear (Action Forms)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

AtmosFear (Action Forms, Kyiv): Cryostasis: Sleep of Reason (Анабиоз: Сон разума). CMF models — characters with a skeleton and CHA animations, props; CSF level sectors with the entities placed in them; materials from the game's shader scripts, textures from `Data/Textures`.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/atmosfear
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/atmosfear
```

## Usage

The whole engine:

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { atmosfearEngine } from '@gmvjs/atmosfear';

const session = new ViewerSession(createRegistry([atmosfearEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import cryostasis from '@gmvjs/atmosfear/cryostasis';

const session = new ViewerSession(createRegistry([cryostasis.engine]), cryostasis.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/atmosfear/cryostasis` | `cryostasis` | Cryostasis: Sleep of Reason | 🟡 beta | open the game folder (or its `Data`): shaders in `Data/Scripts/description/Materials`, entities in `entities.cfg` / `characters.cfg`, textures in `Data/Textures`; checked on all 19 levels and 915 models |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `atmosfear-cmf` | AtmosFear model | `.cmf` (+ `.cha` animations) | 🟡 beta |
| `atmosfear-csf` | AtmosFear level sectors | `.csf` | 🟡 beta |

The files are flat chunk streams (`u32 id, u32 size, data`); CMF and CSF start with `UBFC`.

### Models (CMF)

- **Geometry:** quads (a triangle repeats its third index), per-face UVs (four u, then four v), a material index per face; vertices are split by UV, normals are smoothed per source vertex.
- **Materials:** shader names (`0x2041`) looked up in `Data/Scripts/description/Materials/Default/**/*.cfg` (`texture_diffusemap`, `texture_normalmap`; the `if (…)` variants — bloody, snowy — are skipped); older models list texture names (`0x0003`). Helper materials (`Hidden`, `NoMaterial`, `*_volume`…) are hidden.
- **Skeleton and skinning:** bones (names, model-space positions, parents), two bones and weights per vertex (or one bone per vertex).
- **Animations (CHA):** per bone a model-space position and a rotation (x y z w) per frame, the rotation turning the bone from its bind orientation; converted into parent-relative channels. The list is `Data/Tracks/<the model's folder under Data/Models>/**/*.cha`, read when chosen; a `.cha` can also be added by hand.

### Levels (CSF)

- Every `.csf` of `Data/Areas/<level>/Sectors` (`level.csf`, `outsideship.csf`…) is loaded together; sector geometry is merged by material, per-corner colors become vertex shading.
- **Entities:** each sector lists entity types with positions and rotations; models come from `entity <type> { model … }` (`entities.cfg`) and `res.setupcharacter { name … model … }` (`characters.cfg`, relative to `Models/Characters`), placed as instances in their bind pose. Spawn points and helpers are skipped.

## Dependencies

- `@gmvjs/core` — plugin API, types, folder archive, level builder, skeleton

## Not done yet

- Lighting (the game lights dynamically; light entities are not read), the sky (`Textures/LEVELS/Skies`), particles and water
- Vertex animation in CHA (`0xE016`, cloth and faces), the `.trs` / `.bones` tracks of devices and weapons
- Physics shapes (`.phys`), paths, scripts; Vivisector (AtmosFear 3) is not checked

## License

MIT

Format notes follow [AtmosFear-Noesis-Importer](https://github.com/ExIfDev/AtmosFear-Noesis-Importer) (Apache-2.0) and [cmm](https://github.com/Game3DEE/cmm) (`vivisector_cmf.ksy`); CSF sectors, entities and CHA animations were worked out from the game files.

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
