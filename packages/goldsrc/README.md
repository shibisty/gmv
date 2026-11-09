# @gmvjs/goldsrc — GoldSrc (Valve)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

GoldSrc (Valve; Half-Life 1, Counter-Strike 1.6): MDL v10 with skeleton and animations; textures inside the model or in an external `*T.mdl`, sequence groups `*01.mdl…`.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/goldsrc
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/goldsrc
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { goldsrcEngine } from '@gmvjs/goldsrc';

const session = new ViewerSession(createRegistry([goldsrcEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import hl1 from '@gmvjs/goldsrc/hl1';

const session = new ViewerSession(createRegistry([hl1.engine]), hl1.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/goldsrc/hl1` | `goldsrc` | Half-Life 1 / Counter-Strike 1.6 (GoldSrc) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `goldsrc-mdl` | GoldSrc MDL (v10) | `.mdl` | 🟡 beta |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- BSP v30 maps and WAD textures

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
