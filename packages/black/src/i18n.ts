// English texts of the black engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Black (PS2)",
  "presets": {
    "black": {
      "title": "Black (PlayStation 2, 2006) — levels straight from the DVD image",
      "hint": "Open the DVD image (.iso) with “Open image…”: the ISO 9660 file system is read straight from the image. A whole level is LEVELS/LEVEL_NN/LEVEL.AWD (all UNIT_*.BIN units of that folder are put together), a single unit is UNIT_NN.BIN. The world is made of chunks with lightmaps (merged into one atlas), props are placed where they belong with baked vertex lighting; the nearest level of detail is shown. PS2 textures are read through an emulation of the GS memory (PSMT4/PSMT8 unswizzling, CLUT palettes).",
      "archiveLabel": "Open disc image (.iso)…"
    }
  }
};
