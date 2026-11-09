// English texts of the eagl4 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "EAGL 4 (EA, Black Box): Need for Speed World",
  "presets": {
    "nfsworld": {
      "title": "Need for Speed: World (Black Box) — cars and the city",
      "hint": "Open “Game folder” (the folder with nfsw.exe). Cars: CARS/<car>/GEOMETRY.bin — textures come from TEXTURES.BIN next to it, CARS/TEXTURES.BIN and GLOBAL; LOD A is shown: the body and the stock kit, wheels and brake discs are placed by the body wheel arches, other tuning parts are in the mesh list. The “Model look” panel picks the paint colour, a vinyl (CARS/VINYLS, on the sides or the hood) and wheels with rims from the CARS/WHEELS* libraries; the licence plate is the “world” plate background; LOD B–E are in the mesh list. City: TRACKS/L5RA.BUN — the whole city (about a minute, 7M triangle budget), TRACKS/STREAML5RA_<N>.BUN — a single section; shared objects and textures are taken from STREAML5RA_0x*.BUN files."
    }
  }
};
