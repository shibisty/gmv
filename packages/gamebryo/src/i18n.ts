// Английские тексты движка gamebryo (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "fo3": {
      "hint": "NIF 20.2.0.7. Open the Meshes/Textures .bsa and pick a model from the list (or load .nif and textures as files). Characters and creatures come with their skeleton (skeleton.nif) and .kf animations.",
      "archiveLabel": "Open .bsa…"
    },
    "fnv": {
      "hint": "NIF 20.2.0.7. .bsa archives (zlib). Skinning via skeleton.nif, .kf animations (characters/_male/locomotion/mtidle.kf and others).",
      "archiveLabel": "Open .bsa…"
    },
    "skyrim": {
      "hint": "NIF 20.2.0.7, BSA v104. Skinning and .kf animations (Havok .hkx is not supported).",
      "archiveLabel": "Open .bsa…"
    },
    "skyrimse": {
      "hint": "BSTriShape, BSA v105 (LZ4). Skinned SSE meshes are not shown yet.",
      "archiveLabel": "Open .bsa…"
    }
  }
};
