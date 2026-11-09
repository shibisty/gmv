# @gmvjs/4a — 4A Engine

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

4A Engine (Metro 2033): `content.vfi` + `.vfs` archives (QuickLZ), levels with `level.bin` objects and baked lighting, `.model/.mesh/.skeleton` models, `.motion` animations, `.512/.1024/.2048` textures, `_bump` maps.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/4a
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/4a
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { fourAEngine } from '@gmvjs/4a';

const session = new ViewerSession(createRegistry([fourAEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import metro2033 from '@gmvjs/4a/metro2033';

const session = new ViewerSession(createRegistry([metro2033.engine]), metro2033.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/4a/metro2033` | `metro2033` | Metro 2033 (2010) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `4a-level` | 4A: level (maps/<level>/level + level.geom_pc) | by path `/(^|\/)maps\/[^/]+\/level$/` | 🟡 beta |
| `4a-model` | 4A: model (.model, .mesh + .skeleton) | `.model`, `.mesh` + `.motion` animations | 🟡 beta |

## Archives

- `4a-vfi` — 4A: .vfi index + .vfs data (Metro 2033) (`.vfi`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Detail textures
- Metro Redux, Last Light, Exodus (the layouts are known)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
