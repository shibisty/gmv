# @gmvjs/j2me — Java ME (J2ME) mobile games

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Java ME (J2ME) mobile games of the 2000s (Nokia, Sony Ericsson, Samsung, Siemens, Motorola…): a `.jar` / `.jad` is identified from its MIDlet attributes and the APIs its classes use; M3G (JSR-184, Mobile 3D Graphics) models are read with textures, skinning, node animations and whole scenes, Mascot Capsule V3 figures (`.mbac`) with bones, `.mtra` actions and 8-bit `.bmp` textures.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/j2me
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/j2me
```

## Usage

The whole engine:

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { j2meEngine } from '@gmvjs/j2me';

const session = new ViewerSession(createRegistry([j2meEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import j2me from '@gmvjs/j2me/j2me';

const session = new ViewerSession(createRegistry([j2me.engine]), j2me.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/j2me/j2me` | `j2me` | Java ME (J2ME) — mobile games: jar / jad, M3G and Mascot Capsule models | 🟡 beta | checked on 27 games with M3G (Glu, EA Mobile, Digital Chocolate, I-play, Superscape, Nokia…) — 26 open, one uses In-Fusio's own format under the `.m3g` name — and 19 with Mascot Capsule (Fishlabs, Gameloft, THQ, Hudson…) — all with plain or swapped files open; 3 keep figures in their own containers |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `j2me-game` | Java ME game: name, vendor, version, profile from `.jad` / `META-INF/MANIFEST.MF`, APIs used (M3G, Mascot Capsule, MMAPI, MIDP 2 Game API, Nokia / Siemens / Samsung / Motorola / Sony Ericsson extensions, OpenGL ES) from the class constant pools; every M3G model of the jar lined up along X | `.jar`, `.jad` (finds its `.jar` by `MIDlet-Jar-URL` or name) | 🟡 beta |
| `j2me-m3g` | M3G (JSR-184) file | `.m3g` | 🟡 beta |
| `j2me-mbac` | Mascot Capsule V3 figure; actions from a `.mtra`, the texture from a `.bmp` with the same name | `.mbac` (+ `.mtra`, `.bmp`) | 🟡 beta |

Inside a jar, models are also found without extensions (by their magic: `«JSR184»`, `MB`, `MT`, `BM`).

### M3G

- Sections (uncompressed or zlib) of objects serialised with their class chain (Object3D → Transformable → Node → Group / Mesh …), 1-based references.
- **Scene:** every Node is a skeleton node, local = T · R · S · M (the JSR-184 order); World / Group / Mesh / SkinnedMesh / MorphingMesh (base shape); sprites, cameras and lights are not drawn.
- **Geometry:** VertexArray (8/16-bit, raw or delta-encoded) × scale + bias, normals, first texture coordinates, per-vertex colors (as shading); TriangleStripArray (implicit or explicit indices) → triangles.
- **Materials:** Texture2D → Image2D (ALPHA / LUMINANCE / LUMINANCE_ALPHA / RGB / RGBA, with or without a palette) or an external PNG (ExternalReference); without a texture — Material diffuse color; alpha threshold / alpha blending → alpha test; additive meshes and meshes with rendering disabled are hidden.
- **Skinning:** SkinnedMesh bone references (vertex ranges with weights, up to 4 per vertex); the at-rest pose is the loaded transforms, as `SkinnedMesh.addTransform` does.
- **Animations:** AnimationTrack TRANSLATION / ORIENTATION / SCALE of nodes; controllers with the same timing make one animation (exporters often give every track its own controller); time in milliseconds × controller speed.

### Mascot Capsule V3

Layout as read by the open micro3d implementation of [J2ME Loader](https://github.com/nikita36078/J2ME-Loader) (Apache-2.0).

- **MBAC v2–v5:** vertex formats 1 (int16) and 2 (bit-packed chunks of 8/10/13/16-bit components), normal formats 1 and 2 (7-bit x/y + sign, or a table entry), textured polygons in formats 1–3 and coloured polygons (palette of colours), quads split into two triangles; v5 patterns (polygon subsets switched by the game) — pattern 0 is shown, the others are hidden.
- **Bones:** each bone owns a run of consecutive vertices given in its space; world = parent world · bone matrix (3×4, rotation /4096).
- **MTRA:** per action and bone — a fixed matrix, identity, or keyframed translation / scale / direction of the Z axis / roll; the action matrix of every frame is baked into node keys (local = bone · action), 15 frames per second.
- **Textures:** 8-bit BMP, palette index 0 transparent. The game binds textures in code, so they are guessed: a `.bmp` named like the model, otherwise the folder's textures when their number matches, otherwise the largest texture the coordinates fit into (shared atlases).
- **Fishlabs** (Galaxy on Fire, Motoraver, Robot Alliance, V-Rally 3D, Planet Riders…) store `.mbac` / `.mtra` / `.bmp` with the first k bytes swapped with the mirrored last k (k from the file size, as their resource loader does); the same swap restores them.

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP archives, zlib, skeleton

## Not done yet

- Mascot Capsule: textures are guessed (the game binds them in code); figures packed into a game's own container (Gameloft, Digital Chocolate) are not found; sprite / point primitives, lighting flags
- Morph targets, sprites, cameras and lights of M3G scenes; texture transforms and multi-texturing; the up axis of scenes exported Z-up
- 2D content: sprites and tile maps are developer-specific formats (PNGs open as images)
- A catalogue of a whole dump (thousands of jars): name / vendor / 3D API / duplicates

## License

MIT

The M3G reader follows the JSR-184 (Mobile 3D Graphics API) 1.1 specification, "File format".

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
