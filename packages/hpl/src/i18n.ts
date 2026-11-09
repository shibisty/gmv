// Английские тексты движка hpl (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "penumbra": {
      "hint": "Collada models (.dae) via assimp. Choose \"Game folder\" — models and textures are found automatically."
    },
    "amnesia": {
      "hint": ".dae (Collada) models + .mat materials. Skeletons and animations are inside the .dae. Binary .msh is not supported yet."
    },
    "amfp": {
      "hint": "Same as TDD: .dae + .mat."
    }
  }
};
