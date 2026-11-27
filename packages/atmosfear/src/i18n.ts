// English texts of the atmosfear engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "AtmosFear (Action Forms)",
  "presets": {
    "cryostasis": {
      "title": "Cryostasis: Sleep of Reason (AtmosFear)",
      "hint": "Open the \"Game folder…\" — the game folder or its Data: materials come from Data/Scripts/description/Materials, textures from Data/Textures. Models are Data/Models/**/*.cmf (characters with skeletons; animations from Data/Tracks are picked up), levels are Data/Areas/<level>/Sectors/level.csf (every sector of the folder and entities from entities.cfg)."
    }
  }
};
