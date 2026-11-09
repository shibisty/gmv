// Английские тексты движка cast (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "title": "Cast (Call of Duty etc., via export)",
  "presets": {
    "cod": {
      "title": "Call of Duty (CoD4 and later, Black Ops, MW, Warzone…) — Cast export",
      "hint": "Export the model with Greyhound / Wraith / Mako to Cast (textures as PNG/DDS) and open the export with \"Game folder…\". Animations are .cast too: the \"+ animation\" button or a click in the list. SEModel/SEAnim: convert to Cast with SECast. CoD1/CoD2 (.iwd: xmodel/xmodelsurfs) are not supported yet.",
      "motionLabel": "+ animation (.cast)"
    }
  }
};
