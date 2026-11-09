// English texts of the source1 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "source": {
      "hint": "MDL + VVD + VTX (v44–49). Open *_dir.vpk together with *_000.vpk… or the \"Game folder…\". VMT/VTF materials are matched automatically. No skeleton or animations yet.",
      "archiveLabel": "Open *_dir.vpk (+ parts)…"
    },
    "vtmb": {
      "hint": "MDL v2531 models (+ .dx80.vtx) and BSP v17 maps (maps/*.bsp: brushes, displacements, lightmap, props). .tth/.ttz textures via VMT. Open the \"Game folder…\" — the whole game folder: Vampire/pack*.vpk and Unofficial_Patch are picked up automatically. Characters get their skeleton and animations — their own and the shared ones from include models (models/character/shared/…, ~1,500 per character, frames are read on selection).",
      "archiveLabel": "Open packNNN.vpk…"
    }
  }
};
