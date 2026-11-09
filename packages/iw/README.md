# @gmvjs/iw — IW Engine (Call of Duty), via Cast export

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

IW Engine (Call of Duty): a bridge for now; models and animations exported by Greyhound / Wraith / Mako / Legion to the Cast format.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/iw
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/iw
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { iwEngine } from '@gmvjs/iw';

const session = new ViewerSession(createRegistry([iwEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import cod from '@gmvjs/iw/cod';

const session = new ViewerSession(createRegistry([cod.engine]), cod.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/iw/cod` | `cod` | Call of Duty (CoD4 and later, Black Ops, MW, Warzone…) — Cast export | 🔌 bridge (via export) | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `cast` | Cast | `.cast` + `.cast` animations | 🔌 bridge (via export) |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- Native fastfiles, the old `xmodel` (CoD1/CoD2, `.iwd`)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
