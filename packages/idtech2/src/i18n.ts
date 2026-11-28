// English texts of the idtech2 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "quake": {
      "title": "Quake (id Tech 2) — BSP maps, MDL models",
      "hint": "Choose \"Game folder\" — id1 (or rerelease/id1, a mod): pak archives open by themselves. Maps maps/*.bsp with lighting (colored from .lit), monsters and items; the palette gfx/palette.lmp comes from pak0.pak.",
      "archiveLabel": "Open .pak…"
    },
    "quake2": {
      "title": "Quake II — BSP maps, MD2 models",
      "hint": "Choose \"Game folder\" — baseq2 (or rerelease/baseq2): pak archives open by themselves. Maps maps/*.bsp with .wal textures (palette pics/colormap.pcx), lighting and MD2 models of monsters and items.",
      "archiveLabel": "Open .pak…"
    }
  }
};
