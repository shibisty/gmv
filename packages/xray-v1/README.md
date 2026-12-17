# @gmvjs/xray-v1 — X-Ray Engine 1.x

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

X-Ray Engine 1.x (S.T.A.L.K.E.R.: 1.0 Shadow of Chernobyl, 1.5 Clear Sky, 1.6 Call of Pripyat; the parser tells the versions apart itself): OGF v4 models with skeletons and animations (embedded and external `.omf`, body parts), `.db`/`.xdb` archives (including Shadow of Chernobyl's encrypted `gamedata.db*` and the open tables of the 2006–2007 builds), compiled levels with grass from `level.details` and detail textures (the terrain sharp up close: four layers by its mask), `.dm` details, SDK sources (`.object`, `.skl/.skls`, `.level` scenes) and export to X-Ray SDK 0.7.

An engine plugin for [`@gmvjs/core`](../core/README.md): formats, archives and game presets. Heavy parsers are loaded on demand (`import()` inside `load`), so adding the package costs almost nothing until a file of this engine is opened.

## Installation

```sh
npm i @gmvjs/core @gmvjs/xray-v1 @gmvjs/codecs
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/xray-v1 jsr:@gmvjs/codecs
```

## Usage

The whole engine (all games):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { xrayV1Engine } from '@gmvjs/xray-v1';

const session = new ViewerSession(createRegistry([xrayV1Engine]));
```

One game: a package subpath (the game preset and an engine limited to that game):

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import soc from '@gmvjs/xray-v1/soc';

const session = new ViewerSession(createRegistry([soc.engine]), soc.preset.id);
```

## Games (subpaths)

| Import | Preset | Game | Status | Only for this game |
|---|---|---|---|---|
| `@gmvjs/xray-v1/soc` | `stalker-soc` | S.T.A.L.K.E.R.: Shadow of Chernobyl | 🟡 beta | `soc-key.ts`; the `gamedata.db*` file table key is looked up in the user's `bin/XR_3DA.exe`; the package contains no keys |
| `@gmvjs/xray-v1/cs` | `stalker-cs` | S.T.A.L.K.E.R.: Clear Sky | 🟡 beta | — |
| `@gmvjs/xray-v1/cop` | `stalker-cop` | S.T.A.L.K.E.R.: Call of Pripyat | 🟡 beta | — |
| `@gmvjs/xray-v1/build-2001` | `stalker-build-2001` | Shadow of Chernobyl builds (group «Билды S.T.A.L.K.E.R.: Тень Чернобыля»): 2001 demos 749/756/788 | 🟡 beta | `ogf-old.ts`, `level-old.ts` |
| `@gmvjs/xray-v1/build-2002` | `stalker-build-2002` | Shadow of Chernobyl builds: 1096–1465 (2002 – early 2003) | 🟡 beta | `xrp.ts`, `ogf-old.ts`, `level-old.ts` |
| `@gmvjs/xray-v1/build-2003` | `stalker-build-2003` | Shadow of Chernobyl builds: 1469–1865 (2003 – 2004, `.xp*` archives) | 🟡 beta | `xrp.ts`, `ogf-old.ts`, `level-old.ts` |
| `@gmvjs/xray-v1/build-2005` | `stalker-build-2005` | Shadow of Chernobyl builds: 1893–2307 (2004 – 2005, `.xp*` archives, OGF v4) | 🟡 beta | — |
| `@gmvjs/xray-v1/build-2006` | `stalker-build-2006` | Shadow of Chernobyl builds: 2559–2947 (2006 – 2007, `.db` archives with an open table) | 🟡 beta | — |
| `@gmvjs/xray-v1/sdk` | — | export to X-Ray SDK 0.7 (`ExporterPlugin` `xray-sdk`): `.object`, `.level` + `scene_object.part`, DDS + `.thm`; also used for Metro maps | — | `export.ts`, `write-object.ts`, `write-scene.ts` |

## Formats

| id | What | Files | Status |
|---|---|---|---|
| `xray-ogf` | X-Ray OGF | `.ogf` + `.omf`, `.skl`, `.skls` animations | 🟡 beta |
| `xray-object` | X-Ray SDK .object | `.object` + `.omf`, `.skl`, `.skls` animations | 🟡 beta |
| `xray-level` | X-Ray: compiled level (level + level.geom) | by path `/(^|\/)levels\/[^/]+\/level$/` | 🟡 beta |
| `xray-level-old` | X-Ray: level of the early builds (one `level` file, XRLC 4–12; grass from `level.details` v2) | by path `/(^|\/)level$/` + header | 🟡 beta |
| `xray-dm` | X-Ray: detail (.dm: grass, bushes) | `.dm` | 🟡 beta |
| `xray-scene` | X-Ray SDK: level (.level + scene_object.part) | `.level` | 🟡 beta |

## Detail textures of levels

The colour map of the terrain is stretched over the whole level, so up close it is blurred; the game multiplies it by
repeating detail textures (`colour × 2 × detail`). Both level loaders (`xray-level`, `xray-level-old`) fill `Mesh.detail` from
the open folders and archives:

- **terrain**: its shader's blender in `shaders.xr` names four layers (`R2-R`, `R2-G`, `R2-B`, `R2-A`), mixed per texel by the
  RGBA of `<texture>_mask` (weights normalized to their sum); without the mask, the blender's one *Detail map*;
- **other materials**: the detail texture of the colour texture from `textures\textures.ltx` `[association]` (Shadow of
  Chernobyl, builds) or its `.thm` (chunk `0x815`; Clear Sky, Call of Pripyat);
- the scale (repeats per UV unit) is that of the colour texture's association, 100 without one; detail textures are halved
  to 1024² at most (one texture array per set of layers).

Missing files leave details out and are listed in the model info. The renderer draws them with `DrawOptions.detail` (on by
default).

## Archives

- `xray-xrp` — early builds: `.xrp` (2002 – March 2003, LZHUF) and `.xp`, `.xp0`… (May 2003 – 2005, LZO); open from “Game folder” by themselves
- `xray-db` — X-Ray .db / .xdb (Clear Sky, Call of Pripyat) (`.db`, `.xdb`, `.db0`, `.xdb0`, `.db1`, `.xdb1`, `.db2`, `.xdb2`…)

## Export

- `xray-sdk` — S.T.A.L.K.E.R.: X-Ray SDK 0.7 sources (subpath `@gmvjs/xray-v1/sdk`)

## Dependencies

- `@gmvjs/core` — plugin API, types, ZIP/folder archives, zlib, DDS/BC, geometry
- `@gmvjs/codecs` — LZO

## Not done yet

- Builds of 2006–2007: `.db` tables checked on 2939 and 2945 (open) and the spring 2007 multiplayer build (encrypted); their models and levels are those of the game
- Binary `.level` files of old SDKs (no samples)
- SDK: checking in LevelEditor, mapping materials to shaders/gamemtl, writing OGF/OMF

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
