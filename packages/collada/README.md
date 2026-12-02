# @gmvjs/collada — fast Collada (.dae) parsing

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

A lightweight `.dae` parser without WASM: geometry (`triangles`, `polylist`), UVs, normals, materials, scene nodes, skins and node animations. Needed where assimp is overkill: BeamNG vehicle flexbodies are built from hundreds of `.dae` files, and each must be parsed quickly and synchronously.

## Installation

```sh
npm i @gmvjs/core @gmvjs/collada
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/collada
```

```ts
import { parseCollada } from '@gmvjs/collada';

const scene = parseCollada(text);
```

Exports: `parseCollada`, types `ColladaScene`, `ColladaMesh`, `ColladaNode`, `ColladaOptions`.

Options: `nodes` — take only nodes with these names; `skip(name)` — skip a node with its subtree (engine helper nodes). `scene.nodes` lists every node with its world matrix (skipped ones too), so engine conventions such as HPL1 `_ref_` entity nodes can be read from it. Skin controllers (`instance_controller`) are drawn in the bind pose (`bind_shape_matrix` × the source geometry).

`parseColladaRig(xml, { skip })` reads a skinned model: the scene nodes (local and world matrices, `INV_BIND_MATRIX` of skin joints), skin meshes with up to 4 joints per vertex (joints matched by node sid, name or id), and geometry attached rigidly to nodes. `colladaMotion(xml, name, target)` turns `<library_animations>` into a node animation: channels `node/sid`, `node/sid.X|Y|Z|ANGLE`, `node/sid(i)(j)`; per node the key times are merged, the local matrix is rebuilt from the node's transform elements with linearly interpolated values and split into TRS keys (30 per second).

Collada 1.3 is read as well: `<library type="GEOMETRY">` and friends, inputs with `idx`, `<instance url>` in nodes placed right in `<scene>`, textures through `<library type="TEXTURE">` and the material pass `TEXTURE` input (assimp fails on such files, e.g. the old Penumbra props).

This is not an engine plugin: there are no formats or presets here. To open an arbitrary `.dae` in the viewer, use `@gmvjs/assimp`.

## Dependencies

- `@gmvjs/core` — types and geometry

Used by: `@gmvjs/torque3d`, `@gmvjs/hpl1`, `@gmvjs/hpl2`.

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
