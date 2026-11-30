// English texts of the segarally engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Sega Rally Championship (PC)",
  "presets": {
    "sega-rally": {
      "title": "Sega Rally Championship (PC, 1997) — tracks and cars straight from the disc image",
      "hint": "Open the disc image (the .bin of track 1 of the .cue — the data is on Track 01, the other tracks are music) with “Open disc image…”, or the game folder. Tracks are SRALLY/desert.mdl, forest.mdl, mount.mdl, lake.mdl (and the split-screen *2p.mdl): every segment in place with its textures from the .tex (BPE-packed). Cars are in SRALLY/object.mdl (in-game models, wheels, sprite trees) and select.mdl (the car selection menu): the blocks are laid out in a row.",
      "archiveLabel": "Open disc image (.bin / .img / .iso)…"
    }
  }
};
