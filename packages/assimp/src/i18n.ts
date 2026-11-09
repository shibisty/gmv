// English texts of the assimp engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "assimp (bridge)",
  "groups": {
    "Форматы (assimp)": "Formats (assimp)"
  },
  "presets": {
    "assimp-auto": {
      "title": "Auto (any assimp format)",
      "hint": "For .obj/.gltf, select the .mtl/.bin together with the model."
    },
    "obj": {
      "hint": "Select the .obj and .mtl together (Ctrl/Shift)."
    },
    "other": {
      "title": "Other (LWO, BVH, DXF, 3MF, MS3D, ASE…)"
    }
  }
};
