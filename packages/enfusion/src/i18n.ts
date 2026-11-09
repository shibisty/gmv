// English texts of the enfusion engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "reforger": {
      "title": "Arma Reforger (Enfusion)",
      "hint": "Open “Game folder” (Arma Reforger or its addons): the .pak archives connect by themselves. Assembled objects are the prefabs Prefabs/…/*.et: vehicles with doors, wheels and roof, characters with head, uniform and gear, weapons with attachments. Single models are Assets/…/*.xob (vehicles, weapons, characters, buildings, vegetation); the .emat material and .edds textures are found from the model’s references. The most detailed LOD is shown. Worlds are worlds/<world>/<world>.ent (Arland, Everon = Eden, Cain…): terrain with its colour map and the objects (buildings, vegetation, rocks) at simpler LODs; this needs the whole game folder (resourceDatabase.rdb in addons).",
      "archiveLabel": "Open .pak (addons/*/data*.pak)…"
    }
  }
};
