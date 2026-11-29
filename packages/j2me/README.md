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
| `@gmvjs/j2me/j2me` | `j2me` | Java ME (J2ME) — mobile games: jar / jad, M3G and Mascot Capsule models | 🟡 beta | checked on a dump of 41,675 jars (≈8,400 games): 1,897 jars use 3D; models are found in 1,547 (also inside the games' own containers: Gameloft, Namco, EA, Ubisoft, Hands-On, Sega…, LZMA-packed ones, and the meshes of Gameloft's own engines: Asphalt 3, Nitro Street Racing, K.O. Fighters, Midnight Pool 2, DogZ 3D, Pro Rally Racing); the rest use other engines' files under the `.m3g` name (In-Fusio, a "GNS" format) or encrypted ones (Fishlabs Gladiator arenas). 350 jars keep models in other own formats or build them in code (Mr. Goodliving, DS Effects, Synergenix, Gameloft Guitar Legend / Rock Tour, Nokia…) |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `j2me-game` | Java ME game: name, vendor, version, profile from `.jad` / `META-INF/MANIFEST.MF`, APIs used (M3G, Mascot Capsule, MMAPI, MIDP 2 Game API, Nokia / Siemens / Samsung / Motorola / Sony Ericsson extensions, OpenGL ES) from the class constant pools; every M3G model of the jar lined up along X | `.jar`, `.jad` (finds its `.jar` by `MIDlet-Jar-URL` or name) | 🟡 beta |
| `j2me-m3g` | M3G (JSR-184) file | `.m3g` | 🟡 beta |
| `j2me-mbac` | Mascot Capsule V3 figure; actions from a `.mtra`, the texture from a `.bmp` with the same name | `.mbac` (+ `.mtra`, `.bmp`) | 🟡 beta |

Inside a jar, models are also found without extensions (by their magic: `«JSR184»`, `MB`, `MT`, `BM`), and inside the games' own containers (`res/61`, `data018.bar`, `map.dat`, `XmenMods.cat`…): an embedded M3G is cut by the file size in its header, an MBAC / MTRA runs to the next candidate and is kept when it parses, a BMP by its header. Such models are named `container @offset`; a container's textures go to its figures, its action tables only when it holds one figure. Many models are laid out in a grid.

### M3G

- Sections (uncompressed or zlib) of objects serialised with their class chain (Object3D → Transformable → Node → Group / Mesh …), 1-based references.
- **Scene:** every Node is a skeleton node, local = T · R · S · M (the JSR-184 order); World / Group / Mesh / SkinnedMesh / MorphingMesh (base shape); sprites, cameras and lights are not drawn.
- **Geometry:** VertexArray (8/16-bit, raw or delta-encoded) × scale + bias, normals, first texture coordinates, per-vertex colors (as shading); TriangleStripArray (implicit or explicit indices) → triangles.
- **Materials:** Texture2D → Image2D (ALPHA / LUMINANCE / LUMINANCE_ALPHA / RGB / RGBA, with or without a palette) or an external PNG (ExternalReference); without a texture — Material diffuse color; alpha threshold / alpha blending → alpha test; additive meshes and meshes with rendering disabled are hidden.
- **Up axis:** models exported Z-up (EA NFS Carbon tracks and cars, Gameloft Real Football pitch and stadium, Superscape bowling lanes) are turned Y-up: Z is the smallest extent, under half of Y, and the model is flat (Z under a fifth of X and Y) or most of its surface faces ±Z; characters and Y-up floors are left as they are.
- **Placeholder images:** some games (Fishlabs) ship 2×2 images and put the real texture in from code; inside a jar it is guessed — a `.png` named like the model, one sharing a word with it (skybox, terrain…), otherwise the largest ordinary texture of the model's folder or a `textures` folder (`ships.png` in Galaxy on Fire).
- **Skinning:** SkinnedMesh bone references (vertex ranges with weights, up to 4 per vertex); the at-rest pose is the loaded transforms, as `SkinnedMesh.addTransform` does.
- **Animations:** AnimationTrack TRANSLATION / ORIENTATION / SCALE of nodes; controllers with the same timing make one animation (exporters often give every track its own controller); time in milliseconds × controller speed.

### Mascot Capsule V3

Layout as read by the open micro3d implementation of [J2ME Loader](https://github.com/nikita36078/J2ME-Loader) (Apache-2.0).

- **MBAC v2–v5:** vertex formats 1 (int16) and 2 (bit-packed chunks of 8/10/13/16-bit components), normal formats 1 and 2 (7-bit x/y + sign, or a table entry), textured polygons in formats 1–3 and coloured polygons (palette of colours), quads split into two triangles; v5 patterns (polygon subsets switched by the game) — pattern 0 is shown, the others are hidden.
- **Bones:** each bone owns a run of consecutive vertices given in its space; world = parent world · bone matrix (3×4, rotation /4096).
- **MTRA:** per action and bone — a fixed matrix, identity, or keyframed translation / scale / direction of the Z axis / roll; the action matrix of every frame is baked into node keys (local = bone · action), 15 frames per second.
- **Textures:** 8-bit BMP, palette index 0 transparent. The game binds textures in code, so they are guessed: a `.bmp` named like the model, otherwise the folder's textures when their number matches, otherwise the largest texture the coordinates fit into (shared atlases).
- **Fishlabs** (Galaxy on Fire, Motoraver, Robot Alliance, V-Rally 3D, Planet Riders…) store `.mbac` / `.mtra` / `.bmp`, and in their M3G games `.m3g` / `.png` too, with byte i swapped with byte n−1−i for every i < k (k from the file size, as their resource loader does: when k passes the middle, the inner pairs are swapped back); the same swap restores them.

### Gameloft engine (Asphalt 3: Street Rules, Nitro Street Racing)

Read as the game's own loader reads them. Packs `mesh1…meshN`: u16 count, u32 offsets, entries; a mesh: u16 vertices, u8 flags, per vertex x y z (int16 or int8 by flags 1 / 2 / 4; x and z negated) and u v (uint16 or uint8 by flags 8 / 16), strip lengths and indices (uint16 or uint8 by flags 32 / 64) of a TriangleStripArray. An entry counts as a mesh only when it is read to its last byte. Textures: the game keeps them in static tables of its classes — a `String[]` of names (`res/<name>.tex` or `.png`) and a `short[][]` indexed by mesh number whose first value is the texture number — and these are read by running the classes' static initialisers on a small stack machine (`classStatics`: constants, array creation and stores, `putstatic`). `res/*.png` and `res/*.tex` carry a u16 length in front.

### Other vendors

- **HeroCraft** (1916 Dogfight, Boats): the bytes of each pair among the first 40 are swapped in M3G and PNG files; restored like the Fishlabs swap.
- **Qplaze** (Nanowarrior): M3G files without the 12-byte identifier (`path|i`); textures are PNG without the signature.
- **Standard formats inside jars:** 3D Studio `.3ds` (OmniGSoft: S.R. Canada, Nine Hole Golf; objects with their texture by file name, Z up) and Quake II `.md2` (Momor Prods: Sentry; the first frame).

### Gameloft engines of 2007–2008

- **LZMA:** files packed whole with LZMA — with a u32 packed size in front (K.O. Fighters, Midnight Pool 2) or raw (Pro Rally Racing) — are unpacked (`lzmaDecode`, a port of the reference decoder) and searched like any file: packs of meshes, embedded M3G (Pro Rally cars and scenery). Referenced as `path|z4#offset:size` / `path|z0#…`.
- **K.O. Fighters / Midnight Pool 2 meshes:** u16 texture, float3 offset + float scale of positions (s16), the same for texture coordinates, u16 indices, u16 strip lengths; textures by number `res/NN.tex` (an LZMA-packed sprite). The boxers' skins are composed by the game at run time, so they are shown untextured; their bones (after the mesh) are not read.
- **DogZ 3D:** packs of u32 end offsets that continue in `<name>1`, `<name>2`… (`path|c#…`); meshes of s16 positions and texture coordinates (× 1/256) and triangle indices, the texture by number in the pack of sprites. The dogs themselves are in another format and are not shown.

### Gameloft sprites (ASprite)

`readASprite` / `aspriteImage`: modules, frame modules, frames, palettes (8888, 4444, 1555, 565 with magenta transparent), pixel encodings I2 / I4 / I16 / I256 and the run-length I64RLE / I127RLE / I256RLE; a frame is drawn into an RGBA image (flips by the frame-module flags). Used for the Gameloft engine textures and for the 2D sheet (below).

## 2D graphics

A game without 3D models opens as a **2D sheet**; a 3D game gets the choice *View: 3D models / 2D graphics* (`Model.options`). The sheet (`sheetModel`, `Model.view2d`) lays out flat quads on the XY plane, one pixel = one unit, shown face-on, without lighting and with sharp texels:

- pictures — PNG / GIF / JPEG / BMP files, also without extensions, after the vendors' tweaks (Fishlabs / HeroCraft swaps, a u16 length in front, PNG without its signature), and PNGs packed inside containers (from the signature to `IEND`);
- Gameloft sprites (ASprite) in files and in packs (u16 / u32 offsets, LZMA): every animation becomes a tile (frames with their offsets and durations, a game tick = 1/15 s), sprites without animations show their frames. Selecting an animation plays it alone, enlarged to the sheet.

A single sprite file (`.bsprite`, Asphalt 3 `res/*.tex`) opens with the `j2me-sprite` format.

## Catalogue of a dump

`catalogJar(bytes, path, deep)` describes one jar (name, vendor, version, profile, APIs, 3D API, number of M3G / MBAC / MTRA files, SHA-1; `deep` also parses every model), `groupGames` groups copies of a game by its name without uploaders' tags (`Wap.SaSiSa.Ru - …`, `**MASYAKA**`, `[NP]`…), `catalogHtml` makes a self-contained report (filter, 3D only, sortable columns, the copies of each game). In the gmv repository:

```sh
npm run j2me-catalog -- <folder> [--out catalog] [--deep] [--seconds N] [--list jars.txt]
```

`<out>.jsonl` is appended, so an interrupted run continues where it stopped; `--seconds` stops on time and writes the report.

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP archives, zlib, skeleton

## Not done yet

- Mascot Capsule: textures are guessed (the game binds them in code); figures packed into a game's own container (Gameloft, Digital Chocolate) are not found; sprite / point primitives, lighting flags
- Morph targets, sprites, cameras and lights of M3G scenes; texture transforms and multi-texturing
- Z-up detection misses Z-up models with tall side walls (Mini Golf Vegas holes) and turns flat Z-facing backdrops
- 2D: tile maps and other vendors' sprite formats (their pictures are shown as files; how a game cuts them into frames is in its code)

## License

MIT

The M3G reader follows the JSR-184 (Mobile 3D Graphics API) 1.1 specification, "File format".

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
