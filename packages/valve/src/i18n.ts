// Английские тексты движка valve (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "goldsrc": {
      "hint": "MDL with animations. External textures (*T.mdl) and animations (*01.mdl) are picked up when you open the \"Game folder…\" (models folder). BSP/WAD maps — not yet."
    },
    "source": {
      "hint": "MDL + VVD + VTX (v44–49). Open *_dir.vpk together with *_000.vpk… or the \"Game folder…\". VMT/VTF materials are matched automatically. No skeleton or animations yet.",
      "archiveLabel": "Open *_dir.vpk (+ parts)…"
    },
    "vtmb": {
      "hint": "MDL v2531 models (+ .dx80.vtx) and BSP v17 maps (maps/*.bsp: brushes, displacements, lightmap, props). .tth/.ttz textures via VMT. Open the \"Game folder…\" — the whole game folder: Vampire/pack*.vpk and Unofficial_Patch are picked up automatically. Characters get their skeleton and animations — their own and the shared ones from include models (models/character/shared/…, ~1,500 per character, frames are read on selection).",
      "archiveLabel": "Open packNNN.vpk…"
    },
    "source2": {
      "title": "Source 2: Dota 2, CS2, Half-Life: Alyx — via glTF export",
      "hint": "Native vmdl_c/vtex_c are not read yet. Export models to glTF/GLB with Source 2 Viewer (ValveResourceFormat) and open them here."
    }
  }
};
