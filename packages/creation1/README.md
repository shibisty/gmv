# @gmvjs/creation1 — Creation Engine 1 (Bethesda)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Creation Engine 1 (Bethesda; Skyrim LE / SE): NIF 20.2.0.7 (bsver 83 / 100) with skinning and `.kf` animations, BSA v104 / v105 archives (LZ4). NIF, KF and BSA parsing comes from [`@gmvjs/gamebryo`](../gamebryo/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/creation1 @gmvjs/gamebryo
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/creation1 jsr:@gmvjs/gamebryo
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { creation1Engine } from '@gmvjs/creation1';

const session = new ViewerSession(createRegistry([creation1Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import skyrim from '@gmvjs/creation1/skyrim';

const session = new ViewerSession(createRegistry([skyrim.engine]), skyrim.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/creation1/skyrim` | `skyrim` | The Elder Scrolls V: Skyrim (LE) | ✅ stable | — |
| `@gmvjs/creation1/skyrimse` | `skyrimse` | The Elder Scrolls V: Skyrim Special Edition | ✅ stable | BSTriShape, BSA v105 (LZ4) |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `creation-nif` | Creation NIF (Skyrim LE/SE) | `.nif` + `.kf` animations | ✅ stable |

## Archives

- `creation-bsa` — Bethesda BSA (v104 Skyrim LE, v105 Skyrim SE) (`.bsa`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/gamebryo` — NIF/KF/BSA parsing (`@gmvjs/gamebryo/load`, `@gmvjs/gamebryo/bsa`)

## Not done yet

- Skinned `BSTriShape` (Skyrim SE)
- Havok `.hkx`, FaceGen
- Fallout 4 / 76: NIF bsver 130+, `.ba2` archives
- Creation Engine 2 (Starfield)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
