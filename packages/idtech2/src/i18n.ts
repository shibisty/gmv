// English texts of the idtech2 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "quake": {
      "hint": "Open pak0.pak: the palette (gfx/palette.lmp) is taken from it. The skin is embedded in the MDL.",
      "archiveLabel": "Open .pak…"
    },
    "quake2": {
      "hint": "Models from pak0.pak; PCX skins are looked up in the archive. Animations are grouped by frame names.",
      "archiveLabel": "Open .pak…"
    }
  }
};
