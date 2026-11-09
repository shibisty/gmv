// Английские тексты движка real-virtuality (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "arma3": {
      "hint": "Open the mod folder (@Mod/addons) with \"Game folder\" or select .pbo files. .p3d models are in the archives; the \"config\" folder of each PBO lists classes (weapons with attachments, uniforms, vests, helmets, soldiers with gear) with textures from the config.",
      "archiveLabel": "Open .pbo (all from addons is fine)…"
    },
    "arma2": {
      "hint": "PBO from the AddOns folder; binarized P3D.",
      "archiveLabel": "Open .pbo…"
    }
  }
};
