// Английские тексты движка ea (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "title": "Electronic Arts (NFS3/HS)",
  "presets": {
    "nfs34": {
      "title": "Need for Speed III: Hot Pursuit / NFS: High Stakes — cars (FCE)",
      "hint": "Open car.viv (a BIGF container) — it holds car.fce and car00.tga. LOD0 is shown. NFS World has its own entry; NFS Underground/MW/Carbon, FIFA and Frostbite are not read yet.",
      "archiveLabel": "Open car.viv…"
    },
    "nfsworld": {
      "title": "Need for Speed: World (Black Box) — cars and the city",
      "hint": "Open “Game folder” (the folder with nfsw.exe). Cars: CARS/<car>/GEOMETRY.bin — textures come from TEXTURES.BIN next to it, CARS/TEXTURES.BIN and GLOBAL; LOD A is shown: the body and the stock kit, wheels and brake discs are placed by the body wheel arches, other tuning parts are in the mesh list. The “Model look” panel picks the paint colour, a vinyl (CARS/VINYLS, on the sides or the hood) and wheels with rims from the CARS/WHEELS* libraries; the licence plate is the “world” plate background; LOD B–E are in the mesh list. City: TRACKS/L5RA.BUN — the whole city (about a minute, 7M triangle budget), TRACKS/STREAML5RA_<N>.BUN — a single section; shared objects and textures are taken from STREAML5RA_0x*.BUN files."
    }
  }
};
