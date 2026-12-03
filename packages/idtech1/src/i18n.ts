// English texts of the idtech1 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "id Tech 1 (Doom)",
  "presets": {
    "doom": {
      "title": "Doom / The Ultimate Doom — levels in 3D (WAD)",
      "hint": "Choose \"Game folder\" (Ultimate Doom) — the WADs open by themselves: levels maps/e1m1.doommap… with walls, floors, ceilings (hidden), sector light, items and monsters. A PWAD (SIGIL) takes the textures it lacks from the IWAD next to it — open them together.",
      "archiveLabel": "Open WAD…"
    },
    "doom2": {
      "title": "Doom II / Final Doom — levels in 3D (WAD)",
      "hint": "Choose \"Game folder\" (Doom 2 or rerelease) — the WADs open by themselves: levels maps/map01.doommap… PWADs (nerve.wad, masterlevels.wad, id1.wad \"Legacy of Rust\") take textures from their resource WADs (id1-res, id1-tex) and from doom2.wad.",
      "archiveLabel": "Open WAD…"
    },
    "doom64": {
      "title": "Doom 64 (2020 remaster) — levels in 3D (DOOM64.WAD)",
      "hint": "Choose the Doom 64 \"Game folder\" or open DOOM64.WAD — levels maps/map01.doommap… with coloured sector light, the remaster's textures and sprites (PNG), items and the monsters of every skill level. Ceilings are hidden by default.",
      "archiveLabel": "Open DOOM64.WAD…"
    }
  }
};
