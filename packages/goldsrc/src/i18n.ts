// English texts of the goldsrc engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "cs16": {
      "title": "Counter-Strike 1.6 (GoldSrc)",
      "hint": "Maps cstrike/maps/*.bsp with WAD textures and lighting, MDL models with animations. Open the \"Game folder…\" — the whole Half-Life folder: WADs, model textures (*T.mdl) and the sky live in cstrike and valve."
    },
    "goldsrc": {
      "title": "Half-Life 1 (GoldSrc)",
      "hint": "Maps valve/maps/*.bsp with WAD textures and lighting, MDL models with animations. External textures (*T.mdl) and animations (*01.mdl) are picked up when you open the \"Game folder…\"."
    }
  }
};
