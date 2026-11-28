// English texts of the hpl2 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "amnesia": {
      "hint": ".msh models (skeleton, .anm animations from the animations folder), .map levels (maps/…), .ent entities; .dae via assimp. Open \"Game folder…\" (the Amnesia folder) — meshes, .mat materials and textures are found by their paths."
    },
    "amfp": {
      "hint": "Same as TDD: .msh / .anm, .map levels, .ent, .mat. \"Game folder…\" is the game folder."
    }
  }
};
