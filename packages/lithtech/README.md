# @gmvjs/lithtech — LithTech Jupiter EX

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

LithTech Jupiter EX (F.E.A.R. Online): LTAR `.arch01` archives, `.mdl` + `.mesh` models, `.tex` textures, materials from the `Loki.gamedb` database, `.anim` animations, `.wld` levels.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/lithtech
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/lithtech
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { lithtechEngine } from '@gmvjs/lithtech';

const session = new ViewerSession(createRegistry([lithtechEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import fear_online from '@gmvjs/lithtech/fear-online';

const session = new ViewerSession(createRegistry([fear_online.engine]), fear_online.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/lithtech/fear-online` | `fear-online` | F.E.A.R. Online (2014) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `lithtech-mdl` | LithTech: model (.mdl + .mesh, F.E.A.R. Online) | `.mdl`, `.mesh` + `.mdl` animations | 🟡 beta |
| `lithtech-world` | LithTech: level (.wld + .wldclnt + .wldmsh, F.E.A.R. Online) | `.wld` | 🟡 beta |

## Archives

- `lithtech-ltar` — LithTech: LTAR archive (.arch00, .arch01) (`.arch01`, `.arch00`)

## Textures

- `lithtech-tex` — `.tex`

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Movable level objects (WorldModel)
- Lights, lightmaps, `.wld` BSP/physics

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
