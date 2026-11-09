// English texts of the core engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from './plugin';

export const EN: EngineTexts = {
  "title": "Common formats",
  "exporters": {
    "obj": {
      "title": "OBJ + MTL (Blender, 3ds Max, any 3D editor)",
      "description": "Bind-pose geometry, UVs, normals and materials with DDS textures — one ZIP. OBJ does not store bones or animations.",
      "fields": {
        "name": {
          "label": "File name"
        },
        "scale": {
          "label": "Scale"
        }
      }
    }
  },
  "groups": {
    "Игры": "Games"
  }
};
