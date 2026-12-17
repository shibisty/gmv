# gmv — Game Model Viewer

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

A TypeScript library for reading game models, maps, textures and animations: a small core and one package per game engine. It runs in the browser, in a Web Worker and in Node ≥ 20, and comes with a WebGL2 renderer. The Game Model Viewer browser extension (Chrome / Firefox), a separate `ext-mv` repository, is built on this library.

Packages are published under the `@gmvjs` scope on [npm](https://www.npmjs.com/org/gmvjs) and on [JSR](https://jsr.io/@gmvjs) (Deno, Bun, Node):

- `@gmvjs/core` — the core;
- `@gmvjs/<engine>` — an engine with all its games;
- `@gmvjs/<engine>/<game>` — a subpath of an engine package: one game (the preset and an engine limited to that game). For example, `@gmvjs/xray-v1/cop`, `@gmvjs/source1/vtmb`.

A package is named after the engine, not the publisher or series: `@gmvjs/4a` (Metro), `@gmvjs/goldsrc` and `@gmvjs/source1` (Valve), `@gmvjs/creation1` (Skyrim). The version is part of the name when the engine has one:

- the number is part of the engine's name: written together, `@gmvjs/unreal2`, `@gmvjs/idtech3`, `@gmvjs/cryengine1`, `@gmvjs/source2`, `@gmvjs/hpl2`, `@gmvjs/real-virtuality4`, `@gmvjs/creation1`, `@gmvjs/dunia1`, `@gmvjs/eagl4`;
- the number is a product version rather than part of the name: with `-v`, `@gmvjs/xray-v1` (X-Ray 1.0–1.6), `@gmvjs/renderware-v3` (RenderWare 3.x);
- the engine has no public version numbers: no number, `@gmvjs/4a`, `@gmvjs/vostok`, `@gmvjs/rage`, `@gmvjs/enfusion`, `@gmvjs/atmosfear`, `@gmvjs/silenthill`, `@gmvjs/segarally`, `@gmvjs/wolf3d`, `@gmvjs/black`, `@gmvjs/goldsrc`, `@gmvjs/kex`, `@gmvjs/spintires`, `@gmvjs/lithtech`, `@gmvjs/gamebryo`, `@gmvjs/iw`;
- the engine has no name: the package is named after the format, `@gmvjs/fce` (NFS III / High Stakes).

Bridges via export (Cast, PSK, glTF, Collada) live in their engine's package: `@gmvjs/iw/cod`, `@gmvjs/unreal4/ue4`, `@gmvjs/source2/gltf`, `@gmvjs/cryengine3/dae`. An engine branch that shares the package format stays in its family's package: Unreal Engine 1 games and Ubisoft's LEAD (Splinter Cell: Conviction, Blacklist) are presets of `@gmvjs/unreal2`. A newer engine version that needs code from an older one depends on it: `@gmvjs/creation1` → `@gmvjs/gamebryo`, `@gmvjs/idtech3` → `@gmvjs/idtech2`, `@gmvjs/cryengine3` → `@gmvjs/cryengine1`, `@gmvjs/real-virtuality4` → `@gmvjs/real-virtuality3`, `@gmvjs/unreal1/3/4/5` → `@gmvjs/unreal2` (PSK parsing), `@gmvjs/source2` → `@gmvjs/source1` (VPK). The other way round only for shared code: `@gmvjs/idtech2` → `@gmvjs/idtech4` (the MD5 parser for the Quake rerelease models).

```sh
npm i @gmvjs/core @gmvjs/renderer @gmvjs/xray-v1             # npm
deno add jsr:@gmvjs/core jsr:@gmvjs/renderer jsr:@gmvjs/xray-v1  # Deno / JSR
```

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { ModelViewer } from '@gmvjs/renderer';
import cop from '@gmvjs/xray-v1/cop';

const viewer = new ModelViewer(canvas);
const session = new ViewerSession(createRegistry([cop.engine]), cop.preset.id);
session.on('model', ({ model }) => viewer.setModel(model));
viewer.start();
```

## Packages

### Foundation

| Package | What | Depends on |
|---|---|---|
| [`@gmvjs/core`](packages/core/README.md) | plugin API, model types, registry and format detection, session, ZIP archives and "Game folder", zlib, DDS/BC/TGA/PCX, OBJ export | — |
| [`@gmvjs/renderer`](packages/renderer/README.md) | WebGL2 renderer, `ModelViewer`, camera | core |
| [`@gmvjs/codecs`](packages/codecs/README.md) | LZO, LZ4, Crunch | — |
| [`@gmvjs/collada`](packages/collada/README.md) | fast `.dae` parsing | core |
| [`@gmvjs/assimp`](packages/assimp/README.md) | the assimp bridge: glTF, FBX, OBJ, DAE and ~20 more formats | core, assimpjs (opt.) |
| [`@gmvjs/all`](packages/all/README.md) | every engine (`allEngines`) and the `gmv.iife.js` build for `<script>` | everything |
| [`@gmvjs/test-utils`](packages/test-utils/README.md) | test helpers (not published) | — |

### Engines and games

| Package | Games (subpaths) | Depends on |
|---|---|---|
| [`@gmvjs/xray-v1`](packages/xray-v1/README.md) | `soc`, `cs`, `cop` — S.T.A.L.K.E.R. (X-Ray 1.0 / 1.5 / 1.6); `build-2001` … `build-2006` — Shadow of Chernobyl builds (2001 demos, 1096–2947: `.xrp`/`.xp`, OGF v2/v3, old levels); `sdk` — export to X-Ray SDK 0.7 | core, codecs |
| [`@gmvjs/xray-v2`](packages/xray-v2/README.md) | `stalker2-2011` — S.T.A.L.K.E.R. 2 prototype (X-Ray 2.0, 2011): `.model` / `.skinned_model` with materials from the sources, `.tga` textures, skeletons, levels (editor projects `.xprj` with terrain) | core |
| [`@gmvjs/4a`](packages/4a/README.md) | `metro2033` — Metro 2033, `metro-last-light` — Metro: Last Light, `metro2033-redux` — Metro 2033 Redux, `metro-last-light-redux` — Metro: Last Light Redux | core, codecs |
| [`@gmvjs/vostok`](packages/vostok/README.md) | `survarium` | core |
| [`@gmvjs/gamebryo`](packages/gamebryo/README.md) | `fo3`, `fnv` — Fallout 3 / New Vegas | core, codecs |
| [`@gmvjs/creation1`](packages/creation1/README.md) | `skyrim`, `skyrimse` | core, gamebryo |
| [`@gmvjs/renderware-v3`](packages/renderware-v3/README.md) | `gta3`, `gtavc`, `gtasa` | core |
| [`@gmvjs/rage`](packages/rage/README.md) | `gta5` | core |
| [`@gmvjs/goldsrc`](packages/goldsrc/README.md) | `cs16` — Counter-Strike 1.6; `hl1` — Half-Life 1 (BSP v30 maps with WAD textures, MDL) | core |
| [`@gmvjs/source1`](packages/source1/README.md) | `hl2` — HL2, CS:S, TF2, GMod…; `vtmb` — Vampire: The Masquerade – Bloodlines | core |
| [`@gmvjs/source2`](packages/source2/README.md) | `cs2` — Counter-Strike 2 (vmdl_c models, vmap_c maps, vmat_c / vtex_c); `gltf` — Dota 2, HL: Alyx via glTF export | core, codecs, source1, assimp |
| [`@gmvjs/idtech1`](packages/idtech1/README.md) | `doom` — Doom / The Ultimate Doom, SIGIL; `doom2` — Doom II, Final Doom, No Rest for the Living, the Master Levels, Legacy of Rust; `doom64` — Doom 64 remaster (WAD levels in 3D with textures, light and thing sprites) | core |
| [`@gmvjs/kex`](packages/kex/README.md) | KEX Engine (Nightdive) remasters: `doom64` — Doom 64, `doom` / `doom2` — DOOM + DOOM II, `quake`, `quake2` (the presets of idtech1 / idtech2 under the KEX name), `.kpf` packages | core, idtech1, idtech2 |
| [`@gmvjs/idtech2`](packages/idtech2/README.md) | `quake` — Quake (BSP maps, MDL); `quake2` — Quake II (BSP maps with the sky cube, MD2); rerelease MD5 models with their sequences, sprites `.spr` / `.sp2` | core, idtech4 |
| [`@gmvjs/idtech3`](packages/idtech3/README.md) | `quake3` — Quake III Arena; `rtcw` — Return to Castle Wolfenstein; `et` — Wolfenstein: Enemy Territory (BSP maps, MD3 / MDC) | core, idtech2 |
| [`@gmvjs/idtech4`](packages/idtech4/README.md) | `doom3` — Doom 3; `doom3-bfg` — DOOM 3 BFG Edition (`.resources`, `.bproc`, `.bimage`); `quake4` — Quake 4 (.proc levels with entity models, MD5 models and animations) | core |
| [`@gmvjs/unreal1`](packages/unreal1/README.md) | `ue1` — via PSK export (Unreal and UT99 are read natively by `@gmvjs/unreal2`) | core, unreal2 |
| [`@gmvjs/unreal2`](packages/unreal2/README.md) | native: `lineage2` — Lineage II; `ut2004` — Unreal Tournament 2004; `unreal2-awakening` — Unreal II: The Awakening; `splinter-cell`, `splinter-cell-ct`, `splinter-cell-da` — Splinter Cell, Chaos Theory, Double Agent (multiplayer); `splinter-cell-conviction`, `splinter-cell-blacklist` — Conviction and Blacklist (Ubisoft LEAD, a UE 2.5 branch: EPCK containers, Xbox 360 LZX); `unreal-gold`, `ut99` — Unreal Gold and UT99 (Unreal Engine 1); `ue2` — other UE2 games via PSK export | core |
| [`@gmvjs/unreal3`](packages/unreal3/README.md) | `ut3` — Unreal Tournament 3 (native); `ue3` — other UE3 games via PSK export | core, unreal2 |
| [`@gmvjs/unreal4`](packages/unreal4/README.md) | `ue4` — via PSK export | core, unreal2 |
| [`@gmvjs/unreal5`](packages/unreal5/README.md) | `ue5` — via PSK export | core, unreal2 |
| [`@gmvjs/cryengine1`](packages/cryengine1/README.md) | `farcry` | core |
| [`@gmvjs/cryengine3`](packages/cryengine3/README.md) | `cgf` — Crysis 2/3, Hunt, KCD…; `dae` — via Cryengine Converter | core, cryengine1; assimp (opt.) |
| [`@gmvjs/dunia1`](packages/dunia1/README.md) | `farcry2` — Far Cry 2; `avatar` — James Cameron's Avatar: The Game | core, codecs |
| [`@gmvjs/real-virtuality3`](packages/real-virtuality3/README.md) | `arma2` | core, codecs |
| [`@gmvjs/real-virtuality4`](packages/real-virtuality4/README.md) | `arma3` | core, real-virtuality3 |
| [`@gmvjs/enfusion`](packages/enfusion/README.md) | `reforger` | core, codecs |
| [`@gmvjs/atmosfear`](packages/atmosfear/README.md) | `cryostasis` — Cryostasis: Sleep of Reason | core |
| [`@gmvjs/silenthill`](packages/silenthill/README.md) | `silent-hill-1` — Silent Hill (PlayStation), from the CD image | core |
| [`@gmvjs/segarally`](packages/segarally/README.md) | `sega-rally` — Sega Rally Championship (PC), from the CD image | core |
| [`@gmvjs/wolf3d`](packages/wolf3d/README.md) | `wolf3d`, `sod` — Wolfenstein 3D, Spear of Destiny (DOS): levels and VSWAP | core |
| [`@gmvjs/black`](packages/black/README.md) | `black` — Black (PS2), levels from the DVD image | core |
| [`@gmvjs/j2me`](packages/j2me/README.md) | `j2me` — Java ME mobile games (jar / jad, M3G, Mascot Capsule) | core |
| [`@gmvjs/lithtech`](packages/lithtech/README.md) | `fear-online` | core |
| [`@gmvjs/fce`](packages/fce/README.md) | `nfs3` — NFS III / High Stakes | core |
| [`@gmvjs/eagl4`](packages/eagl4/README.md) | `nfsw` — NFS World | core |
| [`@gmvjs/spintires`](packages/spintires/README.md) | `snowrunner`, `mudrunner` | core |
| [`@gmvjs/torque3d`](packages/torque3d/README.md) | `beamng` — BeamNG.drive | core, collada |
| [`@gmvjs/hpl1`](packages/hpl1/README.md) | `penumbra` — Penumbra: Overture / Black Plague / Requiem | core, hpl2, collada, assimp |
| [`@gmvjs/hpl2`](packages/hpl2/README.md) | `amnesia` — Amnesia: The Dark Descent; `amfp` — Amnesia: A Machine for Pigs | core, collada, assimp |
| [`@gmvjs/iw`](packages/iw/README.md) | `cod` — Call of Duty via Cast export | core |

```mermaid
graph LR
  core["@gmvjs/core"]
  codecs["@gmvjs/codecs"]
  collada["@gmvjs/collada"] --> core
  assimp["@gmvjs/assimp"] --> core
  renderer["@gmvjs/renderer"] --> core
  xray["xray-v1"] & gamebryo & rv3["real-virtuality3"] & dunia1 & enfusion & source2 --> codecs
  source2 --> source1
  creation1 --> gamebryo
  idtech3 --> idtech2
  kex --> idtech1 & idtech2
  cryengine3 --> cryengine1
  rv4["real-virtuality4"] --> rv3
  unreal1 & unreal3 & unreal4 & unreal5 --> unreal2
  torque3d & hpl2 & hpl1 --> collada
  hpl1 --> hpl2
  hpl1 & hpl2 & source2 --> assimp
  cryengine3 -.->|optional| assimp
  all["@gmvjs/all"] --> renderer
```

Every engine package depends on `@gmvjs/core` (not shown in the diagram).

Different engines do not depend on each other; only versions of one family do (see above). Shared code (texture decoders, decompressors, Collada, assimp) lives in the core or in separate utility packages.

## Engine package conventions

- The root exports `<id>Engine`, an `EnginePlugin` with all formats, archives, codecs and presets, plus shared parsers useful outside.
- Each game is a subpath `./<game>` (`src/games/<game>.ts`). It exports `preset` (`GamePreset`), `engine` (`pickGames(<id>Engine, preset.id)`) and `default { preset, engine }`. If a game has its own code (archive keys, special formats), the subpath exports that too.
- Parsers are loaded in `load()` via `import()`: an attached engine costs almost nothing until its file is opened.
- English preset texts live in `src/i18n.ts` (`EnginePlugin.i18n.en`), Russian ones in the plugins themselves.
- Game assets and keys are never included in packages or tests. Tests build synthetic files (`@gmvjs/test-utils`), and keys (for example the S.T.A.L.K.E.R.: Shadow of Chernobyl archive key) are looked up in the user's game files.

## Repository layout

```
gmv/
  packages/
    core/  renderer/  codecs/  collada/  assimp/  all/  test-utils/
    xray-v1/  xray-v2/  4a/  vostok/  gamebryo/  creation1/  renderware-v3/  rage/  goldsrc/  source1/  source2/
    idtech1/  idtech2/  idtech3/  idtech4/  kex/  unreal1/ … unreal5/  cryengine1/  cryengine3/  dunia1/
    real-virtuality3/  real-virtuality4/  enfusion/  atmosfear/  silenthill/  segarally/  wolf3d/  black/  j2me/  lithtech/  fce/  eagl4/  spintires/  torque3d/
    hpl1/  hpl2/  iw/
  scripts/             build-package.mjs (one package), build-packages.mjs (all, by dependency),
                       publish-packages.mjs (npm), jsr-config.mjs (deno.json for JSR)
  deno.json            Deno workspace for JSR (generated, like packages/*/deno.json)
  tools/               smoke, peek, j2me-catalog, render-ppm, X-Ray export, retargeting and checks on game files
  docs/ARCHITECTURE.md design: layers, plugin API, session, renderer, adding an engine
  docs/SPLIT.md        how the library was split out of ext-mv
  tsconfig.base.json   shared TypeScript settings (customConditions: gmv-source)
  vite.config.ts       Vite/vite-node: packages from sources
  vitest.config.ts     tests of every package
```

Commands (Node.js ≥ 20.19):

```sh
npm install          # links the workspace packages: node_modules/@gmvjs/* -> packages/*
npm run typecheck
npm test             # Vitest across all packages
npm run build        # each package separately, in dependency order: packages/*/dist
npm run check        # everything together
npm run smoke -- <game folder or archives> [--limit 30]
npm run peek -- <folder or archives> --load <path> --ppm out.ppm
npm run j2me-catalog -- <folder of .jar> [--deep]   # catalogue of Java ME games: JSONL + HTML report
```

### Development and build

- The first condition in every package's `exports` is `gmv-source` → `src/*.ts`. `tsconfig.base.json`, `vite.config.ts` and `vitest.config.ts` enable it, so during development and in tests packages are taken straight from sources, without a build. An application that uses the packages from a working copy (like `ext-mv`) enables the same condition in its Vite (`resolve.conditions: ['gmv-source', ...]`) and `tsconfig` (`customConditions`).
- `npm run build` builds every publishable package: per-file ES modules (Vite, `preserveModules`, other `@gmvjs/*` are external) and `.d.ts` (tsc against the neighbours' `dist`). A published package ships only `dist`.
- Package sources import other packages only by name. Tests may look into a neighbour's sources (`../../xray-v1/src/ogf`): tests are not published.

## License

MIT — [LICENSE](LICENSE).

## Versions

All packages are released together under one version, starting with `0.1.0`.

Releasing (requires rights to the `gmvjs` npm organization):

```sh
npm login
npm run release:dry   # build and a dry-run publish: what goes into each package
npm run release       # types, tests, build and publishing of every package in dependency order
```

`scripts/publish-packages.mjs` skips versions already in the registry, so after a failure (for example an expired 2FA code) it can be run again. Arguments are passed to `npm publish`: `npm run release -- --otp=123456`. A new version: bump `version` in every `packages/*/package.json` and in the `^…` dependencies between them. While the version is `0.x`, a minor version may break the API. Engine packages declare `@gmvjs/core` as a `^` dependency, so an application keeps a single core.

### JSR (Deno)

JSR publishes the TypeScript sources (`src`), not `dist`: Deno, Bun and Node with `npx jsr` take them as they are, and JSR generates `.d.ts` and documentation itself. `packages/*/deno.json` and the root `deno.json` workspace are generated from `package.json` (name, version, description, `exports` with the `gmv-source` condition; `./*` of the core is expanded to every file; `@gmvjs/all/iife` is npm only) — after changing them run `npm run jsr:config` and commit the result.

```sh
npm run jsr:config    # regenerate deno.json
npm run jsr:dry       # check: types, "slow types" (an explicit type on every export), the file list of each package
npm run jsr:publish   # types, tests and publishing of the next batch (asks to sign in to jsr.io in the browser)
```

`deno` comes as a devDependency (`npx deno …`). JSR lets a scope create at most 20 new packages a week, so `scripts/jsr-publish.mjs` publishes in batches: it asks jsr.io what is already there, takes the unpublished packages in dependency order (at most 20 new ones, `--max N`), narrows the workspace to them for the run (the published ones come from JSR) and prints what is left for next time. After a failure or a week later just run it again. Arguments after `--` go to `deno publish`: `node scripts/jsr-publish.mjs --max 5 -- --dry-run`. The public API must not use "slow types": exported functions need a return type, exported constants and class fields a type (`export const engine: EnginePlugin = …`), and packages must not augment other modules with `declare module`. Sources import without extensions; `deno publish` rewrites such imports to real paths (`unstable: ["sloppy-imports"]` in `deno.json`).

Before the first publication the scope and the packages must exist on jsr.io: create the `@gmvjs` scope at [jsr.io/new](https://jsr.io/new); for every package that does not exist yet `deno publish` prints a link to create it and waits (or create them beforehand at jsr.io/new). Publishing from GitHub Actions without a token: link each package to the `shibisty/gmv` repository in its settings on jsr.io, then the `JSR` workflow (`.github/workflows/jsr.yml`, run manually or on a `v*` tag) publishes with provenance.

How the library was split out of `ext-mv`: [docs/SPLIT.md](docs/SPLIT.md).

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
