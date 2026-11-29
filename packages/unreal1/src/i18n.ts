// English texts of the unreal1 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Unreal Engine 1, via PSK export",
  "presets": {
    "ue1": {
      "title": "Unreal Engine 1 (Unreal, Unreal Tournament, Deus Ex…) — PSK/PSA export",
      "hint": "Export the model with UModel (UEViewer) to PSK/PSKX (+ PSA for animations, textures as TGA/PNG) and open the export folder with \"Game folder\". Unreal Gold and UT99 are read natively — separate entries (the @gmvjs/unreal2 package); for other UE1 games (Deus Ex, Rune…) use the export."
    }
  }
};
