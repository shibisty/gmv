// English texts of the wolf3d engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Wolfenstein 3D engine",
  "presets": {
    "wolf3d": {
      "title": "Wolfenstein 3D — levels in 3D (GAMEMAPS, VSWAP)",
      "hint": "Choose \"Game folder\" (base) — GAMEMAPS.WL6 opens by itself: levels maps/NN <name>.w3dmap with walls, doors, items and the enemies of every skill level. The palette is read from WOLF3D.EXE (packed with LZEXE, unpacked on the fly). VSWAP.WL6 opens on its own too — every wall and sprite as a sheet.",
      "archiveLabel": "Open GAMEMAPS.WL6…"
    },
    "sod": {
      "title": "Spear of Destiny — levels in 3D (GAMEMAPS, VSWAP)",
      "hint": "Choose \"Game folder\" (on Steam base/m1; the m2/m3 missions the same way) — GAMEMAPS.SOD opens by itself; the palette comes from SPEAR.EXE.",
      "archiveLabel": "Open GAMEMAPS.SOD…"
    }
  }
};
