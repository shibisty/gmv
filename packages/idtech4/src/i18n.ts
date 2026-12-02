// English texts of the idtech4 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "doom3": {
      "title": "Doom 3 — .proc levels, MD5 models (id Tech 4)",
      "hint": "Choose \"Game folder\" — base (or d3xp): pk4 files open by themselves. Levels maps/**/*.proc with entity models from the .map (including .lwo / .ase and entityDef models); MD5 models with .md5anim animations from the model folder; textures come from .mtr materials.",
      "archiveLabel": "Open .pk4…"
    },
    "doom3-bfg": {
      "title": "DOOM 3 BFG Edition — .bproc levels, models (id Tech 4)",
      "hint": "Choose \"Game folder\" — base: .resources archives open by themselves (except the sound banks). Levels generated/maps/**/*.bproc from maps/<map>.resources with entity models; .bimage textures (DXT, YCoCg) through the .mtr materials.",
      "archiveLabel": "Open .resources…"
    },
    "quake4": {
      "title": "Quake 4 — .proc levels, MD5 models (id Tech 4)",
      "hint": "Choose \"Game folder\" — q4base: pk4 files open by themselves. .proc levels (PROC 4 format) and MD5 models, as in Doom 3.",
      "archiveLabel": "Open .pk4…"
    }
  }
};
