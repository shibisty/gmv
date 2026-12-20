# @gmvjs/unreal5 — Unreal Engine 5, via PSK export

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…): a bridge for now; models and animations exported by UModel / FModel to ActorX PSK/PSKX/PSA. PSK parsing comes from [`@gmvjs/unreal2`](../unreal2/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## S.T.A.L.K.E.R. 2 (native)

Preset `stalker2` (subpath `@gmvjs/unreal5/stalker2`): open the game folder (or `Stalker2/Content/Paks`) — every `.utoc` with its
`.ucas` becomes an archive (`unreal5-iostore`), `global.utoc` gives the native classes. `*.uasset` packages open as models:
StaticMesh with the base color and normal textures of its material instances (looked up across all containers, parents
followed), Texture2D as a flat image (virtual textures included). Oodle blocks need the `oodle` decompressor:

```ts
import { createRegistry } from '@gmvjs/core';
import { unreal5Engine } from '@gmvjs/unreal5';
import { oodleEngine } from '@gmvjs/oodle'; // GPL-3.0-or-later

const registry = createRegistry([unreal5Engine, oodleEngine]);
```

## Native UE5 API (`@gmvjs/unreal5/native`)

Building blocks for reading cooked UE5 games directly, without FModel:

- **IoStore** containers (`.utoc/.ucas`, version 8): `parseUtoc(bytes)`, `new IoStoreReader(toc, partitions).read(i, verify)` —
  chunks, compression blocks, file paths from the directory index, BLAKE3-160 chunk hashes (`blake3`). Oodle blocks need the
  `oodle` decompressor from [`@gmvjs/oodle`](../oodle/README.md) (GPL-3.0, a separate package: add `oodleEngine` to the registry).
- **Class schema** (what a .usmap holds, needed for unversioned properties) is read from the game executable:
  `schemaFromExe(exeBytes)` parses the reflection tables UnrealHeaderTool compiles into the binary. The schema of
  S.T.A.L.K.E.R. 2 ships with the package (`stalker2Schema()`, a separate ~0.7 MB chunk loaded on demand; regenerate it with
  `npm run ue-schema -- <Stalker2-Win64-Shipping.exe> stalker2` after a game update). Compact format: `encodeSchema` / `loadSchema`.
- **Zen packages** (UE 5.3+): `parseZenPackage(bytes)` — names, imports, exports (data offsets), bulk data map;
  `ScriptObjects` (global.utoc chunk) names native classes; `resolveImport` gives `/Script/…` paths or another package's
  export. **Unversioned properties**: `new PropsReader(schema).read(new Reader(bytes, offset, end, names), className)`;
  structs with native serializers are in `NATIVE`.
- **Texture2D**: `readTexture2D(reader, pkg)` after the properties, `decodeTexture(tex, readBulk, maxSize)` → RGBA:
  mips inline or in `.ubulk` / `.uptnl`, **virtual textures** (128 px tiles with borders, Morton order, chunks in `.ubulk`);
  DXT1/3/5, BC4, BC5, BC7, B8G8R8A8, R8G8B8A8, G8, FloatRGBA.
- **StaticMesh**: `readStaticMesh(reader, pkg, readBulk)` — the first LOD with geometry (Nanite meshes: the fallback mesh);
  `staticMeshModel(lod, materials)` gives a gmv `Model` (Y mirrored, Z up); `textureParams`, `pickBaseColor`,
  `pickNormal` for material instances.

## Installation

```sh
npm i @gmvjs/core @gmvjs/unreal5 @gmvjs/unreal2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/unreal5 jsr:@gmvjs/unreal2
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { unreal5Engine } from '@gmvjs/unreal5';

const session = new ViewerSession(createRegistry([unreal5Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import ue5 from '@gmvjs/unreal5/ue5';

const session = new ViewerSession(createRegistry([ue5.engine]), ue5.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/unreal5/ue5` | `ue5` | Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…) — PSK/PSA export (FModel) | 🔌 bridge (via export) | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `unreal5-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + `.psa` animations | 🔌 bridge (via export) |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/unreal2` — PSK/PSA parsing

## Not done yet

- Native `.pak`, IoStore `.utoc/.ucas`, `.uasset`

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
