// English texts of the iw engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "IW Engine (Call of Duty), via Cast export",
  "presets": {
    "cod": {
      "title": "Call of Duty (CoD4 and later, Black Ops, MW, Warzone…) — Cast export",
      "hint": "Export the model with Greyhound / Wraith / Mako to Cast (textures as PNG/DDS) and open the export with \"Game folder…\". Animations are .cast too: the \"+ animation\" button or a click in the list. SEModel/SEAnim: convert to Cast with SECast. CoD1/CoD2 (.iwd: xmodel/xmodelsurfs) are not supported yet.",
      "motionLabel": "+ animation (.cast)"
    }
  }
};
