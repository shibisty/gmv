# @gmvjs/fce — FCE (EA): Need for Speed III / High Stakes

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

FCE cars (Electronic Arts; Need for Speed III: Hot Pursuit, High Stakes) and BIGF archives (`.viv`, `.big`). The engine of these games (pre-EAGL) has no public name, so the package is named after the format. NFS World: [`@gmvjs/eagl4`](../eagl4/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/fce
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/fce
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { fceEngine } from '@gmvjs/fce';

const session = new ViewerSession(createRegistry([fceEngine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import nfs3 from '@gmvjs/fce/nfs3';

const session = new ViewerSession(createRegistry([nfs3.engine]), nfs3.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/fce/nfs3` | `nfs34` | Need for Speed III: Hot Pursuit / NFS: High Stakes — cars (FCE) | 🟡 beta | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `fce` | NFS FCE3/FCE4 | `.fce` | 🟡 beta |

## Archives

- `bigf` — EA BIGF (VIV/BIG) (`.viv`, `.big`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry

## Not done yet

- FSH textures
- NFS III / High Stakes tracks

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
