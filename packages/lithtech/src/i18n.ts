// English texts of the lithtech engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "fear-online": {
      "hint": "Open the game folder (the *.arch01 archives and the Game folder with Game/database/Loki.gamedb are picked up automatically) and choose a .mdl model: weapons weaponsf/…, characters charf/… and char/…, props models/…. Levels: Game/worlds/…/<map>.wld (geometry and prefabs). Animations are found automatically: the model’s own, sets in its folder and its anim/ subfolders (players: Game/charf/…/anim), shared AI sets char/ai/global/…; they are read when picked; add any other set with «+ .mdl».",
      "archiveLabel": "Open *.arch01 archives…"
    }
  }
};
