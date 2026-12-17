// English texts of the 4a engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "metro2033": {
      "hint": "Select content.vfi together with content.vfs0 and textures.vfs0/1 (or the game folder) and open maps/<level>/level (level geometry and objects) or meshes/…/*.model.",
      "archiveLabel": "Open content.vfi + .vfs…"
    },
    "metro-last-light": {
      "hint": "Open the game folder (or content.vfx with all the .vfs) and choose maps/<level>/level (level geometry and objects) or meshes/…/*.model. The patch.vfx0 patch is added automatically.",
      "archiveLabel": "Open content.vfx + .vfs…"
    },
    "metro2033-redux": {
      "hint": "Open the game folder (or content.vfx with all the .vfs) and choose maps/2033/<level>/level (level geometry and objects) or meshes/…/*.model.",
      "archiveLabel": "Open content.vfx + .vfs…"
    },
    "metro-last-light-redux": {
      "hint": "Open the game folder (or content.vfx with all the .vfs) and choose maps/2034/<level>/level (level geometry and objects) or meshes/…/*.model.",
      "archiveLabel": "Open content.vfx + .vfs…"
    }
  }
};
