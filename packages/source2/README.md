# @gmvjs/source2 — Source 2 (Valve)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Source 2 (Valve), Counter-Strike 2 first: compiled resources read natively — models `vmdl_c`, maps `vmap_c` / `vwrld_c` (world nodes, aggregates, entity models), materials `vmat_c` and textures `vtex_c`; VPK v2 archives come from [`@gmvjs/source1`](../source1/README.md). For other Source 2 games there is still a bridge: models exported to glTF/GLB (Source 2 Viewer / ValveResourceFormat) are read by the `assimp` format from [`@gmvjs/assimp`](../assimp/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/source1 @gmvjs/source2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/source1 jsr:@gmvjs/source2
```

## Usage

Counter-Strike 2: the subpath exports the game preset and `engines` — the CS2 slice of this engine plus the VPK reader of `@gmvjs/source1` (a source1 slice without games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import cs2 from '@gmvjs/source2/cs2';

const session = new ViewerSession(createRegistry(cs2.engines), cs2.preset.id);
```

The whole engine: register `@gmvjs/source1` too (for VPK). glTF bridge: the format comes from `@gmvjs/assimp`:

```ts
import { assimpEngine } from '@gmvjs/assimp';
import gltf from '@gmvjs/source2/gltf';

const session = new ViewerSession(createRegistry([gltf.engine, assimpEngine]), gltf.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/source2/cs2` | `cs2` | Counter-Strike 2 | 🟡 beta | open the game folder `game/csgo` (`pak01_dir.vpk` + parts, `maps/*.vpk`) and pick `maps/<map>.vmap_c`; checked on de_dust2, de_mirage, de_inferno, de_nuke, de_ancient, de_anubis, de_vertigo, de_overpass, de_train, de_cache, de_cbble, de_poseidon, cs_office, cs_italy, ar_baggage |
| `@gmvjs/source2/gltf` | `source2` | Source 2: Dota 2, Half-Life: Alyx — via glTF export | 🔌 bridge (via export) | the `assimp` format from `@gmvjs/assimp` |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `source2-vmdl` | Source 2 model | `.vmdl_c` | 🟡 beta |
| `source2-vmap` | Source 2 map | `.vmap_c`, `.vwrld_c` | 🟡 beta |
| codec `vtex_c` | Source 2 texture | `.vtex_c` | 🟡 beta |

### Resources

- **Container:** the compiled resource header (version 12) and its blocks; external references (`RERL`).
- **KeyValues3:** binary KV3 versions 1–5 (two buffers in v5), LZ4 and Zstandard compression, binary blobs, typed and auxiliary-buffer arrays.

### Models (`vmdl_c`)

- Embedded meshes (`CTRL` + `MDAT`, buffers in `MVTX` / `MIDX`, or the older binary `MBUF` / `VBIB` block) or referenced `vmesh_c`; LOD 0 and the default body group (`m_nDefaultMeshGroupMask`: third-person body, no defuse kit…).
- Skeleton (`m_modelSkeleton`) and skinning: up to 4 bones per vertex, mesh-local indices remapped by the model's table.
- Buffers: meshopt vertex and index codecs (v0/v1), optionally Zstandard; several vertex streams per draw call.
- Attributes: position, CS2 packed normals (`R32_UINT`) and the older RGBA8 frame, UV (`R32G32`, `R16G16` float / snorm / unorm).
- Materials `vmat_c`: the color texture (`g_tColor`, layer 1 of blend materials), alpha test (`F_ALPHA_TEST`, `F_TRANSLUCENT`, overlays and decals); tool materials, sky and additive effects are hidden.

### Animations (AnimGraph 2)

- Clips `vnmclip_c`: 48-bit quaternions, quantized translation and scale per track; tracks follow the clip's `vnmskel_c` and are matched to the model bones by name.
- The list comes from the model's graphs (`vnmgraph_c` and their sub-graphs, as referenced); a clip is read when chosen. A `vnmclip_c` can also be added to the model by hand.
- Not yet: root motion, additive layers, the weapon tracks of secondary skeletons, the graph's own blending and state machines.

### Maps (`vmap_c` / `vwrld_c`)

- World nodes (`vwnod_c`): scene objects with their 3×4 transforms and aggregates (draw calls of one model placed as fragments, each with its transform, the lowest LOD per setup).
- Entities (`vents_c`): brush entities and props with models (origin, angles, scales); triggers, buy zones, lights, info entities are skipped.
- Instances keep their placements (selecting, hiding, export by reference), merged by material.
- **Lighting:** the baked irradiance (BC6H) plus the sun of `light_environment` (color, brightness, angles) through the baked shadow mask (`direct_light_shadows`, the light's `bakedshadowindex` channel), N·L rasterized in lightmap space into one RGB lightmap; props without lightmap coordinates get ambient + sun by N·L.
- **Sky:** the `env_sky` material's cubemap (BC6H) as a cube around the map, hidden by default (it closes the view from outside).

### Textures (`vtex_c`)

DXT1/DXT5, BC4/BC5 (ATI1N/ATI2N), BC7, BC6H (HDR, shown tone-mapped), RGBA8888/BGRA8888, I8/IA88; mips are stored smallest first, LZ4-compressed mips are supported; the largest mip up to 1024 px is used.

## Dependencies

- `@gmvjs/core` — plugin API, types, BC decoders (BC6H among them), geometry, level builder
- `@gmvjs/codecs` — LZ4
- `@gmvjs/source1` — VPK v1/v2 archives
- `fzstd` — Zstandard (MIT)
- `@gmvjs/assimp` (peer) — the `assimp` format for the glTF bridge

## Not done yet

- Directional lightmaps, light probes for props, stationary point / spot lights
- The 3D skybox map (`skybox_reference`), normal maps, tints and vertex paint
- Legacy embedded animations (`ANIM` / `ASEQ` blocks), morphs, physics, attachments (weapon in hand)
- Embedded PNG/JPEG/WebP textures, ZSTD-compressed mips
- Other Source 2 games natively (Dota 2, Half-Life: Alyx, Deadlock) — not checked

## License

MIT

Parsing follows [ValveResourceFormat](https://github.com/ValveResourceFormat/ValveResourceFormat) (MIT) and [meshoptimizer](https://github.com/zeux/meshoptimizer) (MIT).

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
