# @gmvjs/unreal5 — Unreal Engine 5, via PSK export

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…): a bridge for now; models and animations exported by UModel / FModel to ActorX PSK/PSKX/PSA. PSK parsing comes from [`@gmvjs/unreal2`](../unreal2/README.md).

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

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
