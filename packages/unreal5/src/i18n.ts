// English texts of the unreal5 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Unreal Engine 5",
  "presets": {
    "stalker2": {
      "title": "S.T.A.L.K.E.R. 2: Heart of Chornobyl (2024)",
      "hint": "Open the game folder (or Stalker2/Content/Paks): the .utoc/.ucas containers are attached automatically. Models are StaticMesh packages (*.uasset, e.g. _Stalker_2/nature/rocks/…/SM_*.uasset) with material textures from all containers; textures (T_*.uasset) open as a flat image, virtual ones included. Needs the Oodle decompressor (@gmvjs/oodle, GPL-3.0). The game's class schema is built in (from Stalker2-Win64-Shipping.exe).",
      "archiveLabel": "Open .utoc + .ucas…"
    },
    "ue5": {
      "title": "Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…) — PSK/PSA export (FModel)",
      "hint": "FModel: export to PSK/PSKX/PSA and textures to PNG. Open glTF from FModel via \"Formats (assimp) → glTF\". S.T.A.L.K.E.R. 2 is read natively (separate preset)."
    }
  }
};
