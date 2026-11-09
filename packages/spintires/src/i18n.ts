// English texts of the spintires engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "snowrunner": {
      "hint": "Open the mod .pak (zip): meshes are prebuild/meshes/*, .pct textures are in pc.pak (open both). Whole trucks from classes/trucks/*.xml.",
      "archiveLabel": "Open mod .pak (+ pc.pak with textures)…"
    },
    "mudrunner": {
      "hint": "Open the mod folder (with Media/ or _m/, _t/) with \"Game folder\": meshes are extension-less files in MeshCache or _m, textures are in TextureCache, _t, colors/default."
    }
  }
};
