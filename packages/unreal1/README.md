# @gmvjs/unreal1 — Unreal Engine 1, via PSK export

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Unreal Engine 1 (Unreal, Unreal Tournament, Deus Ex…): a bridge for now; models and animations exported by UModel / FModel to ActorX PSK/PSKX/PSA. PSK parsing comes from [`@gmvjs/unreal2`](../unreal2/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/unreal1 @gmvjs/unreal2
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/unreal1 jsr:@gmvjs/unreal2
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { unreal1Engine } from '@gmvjs/unreal1';

const session = new ViewerSession(createRegistry([unreal1Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import ue1 from '@gmvjs/unreal1/ue1';

const session = new ViewerSession(createRegistry([ue1.engine]), ue1.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Notes |
|---|---|---|---|---|
| `@gmvjs/unreal1/ue1` | `ue1` | Unreal Engine 1 (Unreal, Unreal Tournament, Deus Ex…) — PSK/PSA export | 🔌 bridge (via export) | — |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `unreal1-psk` | ActorX PSK/PSKX | `.psk`, `.pskx` + `.psa` animations | 🔌 bridge (via export) |

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/unreal2` — PSK/PSA parsing

## Not done yet

- Native `.u`, `.utx`, `.unr` of other UE1 games (Deus Ex, Rune…): Unreal Gold and UT99 are read natively by `@gmvjs/unreal2` (presets `unreal-gold`, `ut99`)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
