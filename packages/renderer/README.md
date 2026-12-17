# @gmvjs/renderer — WebGL2 renderer and viewer

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Displays `@gmvjs/core` models in the browser with WebGL2. The only DOM it needs is a `<canvas>`. It supports:

- skinning in the vertex shader;
- normal maps and PBR;
- baked level lighting, including Source bump lightmaps;
- terrain layers;
- detail textures (`Mesh.detail`: X-Ray terrain, four layers mixed by a mask);
- water and glass with reflection and refraction;
- cell-based culling of large levels;
- ray picking of objects.

## Installation

```sh
npm i @gmvjs/core @gmvjs/renderer
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/core jsr:@gmvjs/renderer
```

## Usage

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { ModelViewer } from '@gmvjs/renderer';
import { source1Engine } from '@gmvjs/source1';

const viewer = new ModelViewer(canvas); // orbit camera, mouse and keyboard, frame loop
const session = new ViewerSession(createRegistry([source1Engine]), 'vtmb');
session.on('model', async ({ model }) => {
  viewer.setModel(model);
  await Promise.all(model.meshes.map(async (_, i) => {
    const t = await session.resolveTexture(i);
    if (t.image) viewer.setTexture(i, t.image);
    const n = await session.resolveNormal(i, t.source);
    viewer.setNormalMap(i, n.image, n.packing);
  }));
});
viewer.start();
```

`viewer.options` holds the display flags (`DrawOptions`):
- textures, wireframe, skeleton, grid;
- normals and their debug view, PBR;
- the lightmap and its brightness, `bumpLightmap`;
- `screenFx` (water and glass);
- `terrainLayers`, `detail` (detail textures up close);
- the `clipY` cut from above, draw distance.

## What's inside

| Module | Purpose |
|---|---|
| `Renderer` | WebGL2: programs, mesh buffers, textures, bones in a float texture. Frame passes: water reflection, the scene into an MSAA buffer, a snapshot with depth, water and glass |
| `ModelViewer` | ties together the renderer, the camera and animation playback (`state`). Input: orbit, WASD flight, selection, moving and rotating objects |
| `OrbitCamera` | orbit and flight |
| `cull` | culling cells for level meshes, testing boxes against the view frustum |
| `mat4` | column-major matrices |
| `DARK_THEME`, `LIGHT_THEME` | background, grid and skeleton colors |

A model with `view2d` (2D sheets: pictures and sprites as flat quads) is drawn face-on, without lighting and the grid, with textures magnified without smoothing.

## Dependencies

- `@gmvjs/core` — model types, tangents (`computeTangents`), ray picking (`pickRay`)

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
