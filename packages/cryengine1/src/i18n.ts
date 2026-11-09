// English texts of the cryengine1 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "CryEngine 1",
  "presets": {
    "farcry": {
      "title": "Far Cry (CryEngine 1) — .cgf, .cga, characters and animations",
      "hint": "Open “Game folder” (FarCry) — the FCData/*.pak archives attach automatically. Models .cgf/.cga come from Objects.pak, textures from Textures*.pak; characters get their animations from the .cal next to the model (hundreds, read on selection). Levels are Levels/<level>/<level>.cry: terrain coloured from level.pak, water, objects, entities with models and vegetation.",
      "archiveLabel": "Open .pak…"
    }
  }
};
