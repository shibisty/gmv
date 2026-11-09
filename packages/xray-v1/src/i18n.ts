// English texts of the xray-v1 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "stalker-soc": {
      "title": "S.T.A.L.K.E.R.: Shadow of Chernobyl",
      "hint": "OGF v4. Animations are inside the model or in an external .omf. gamedata.db* archives open through “Game folder” (the file-table key is taken from your game’s bin/XR_3DA.exe) or with “Open .db…” together with XR_3DA.exe; mod .xdb archives and an unpacked gamedata folder open too. External .omf files referenced by a model are attached automatically when the gamedata folder or archives are open; torso animations play together with legs (choose in “Other body parts”). Levels include grass from level.details; SDK sources: .object with skeleton and animations, .skl/.skls.",
      "archiveLabel": "Open .db…"
    },
    "stalker-cs": {
      "title": "S.T.A.L.K.E.R.: Clear Sky",
      "hint": "OGF v4. Open resources.db0–db2 (models and textures) and patches/xpatch_*.db, or a gamedata folder. External .omf files referenced by a model are attached automatically when the gamedata folder or archives are open; torso animations play together with legs (choose in “Other body parts”). Levels include grass from level.details; SDK sources: .object with skeleton and animations, .skl/.skls.",
      "archiveLabel": "Open .db…"
    },
    "stalker-cop": {
      "title": "S.T.A.L.K.E.R.: Call of Pripyat",
      "hint": "OGF v4, including 3- and 4-weight vertices. .db archives as in Clear Sky. External .omf files referenced by a model are attached automatically when the gamedata folder or archives are open; torso animations play together with legs (choose in “Other body parts”). Levels include grass from level.details; SDK sources: .object with skeleton and animations, .skl/.skls.",
      "archiveLabel": "Open .db…"
    }
  },
  "exporters": {
    "xray-sdk": {
      "title": "S.T.A.L.K.E.R.: X-Ray SDK 0.7 sources",
      "description": "For LevelEditor and ActorEditor (Call of Pripyat, SDK 0.7): .object geometry (large maps are split into cells), a .level + scene_object.part scene, DDS + .thm textures — one ZIP. Lights, sectors, the AI grid and the xrLC build are done in the SDK.",
      "fields": {
        "name": {
          "label": "Level name",
          "hint": "Latin letters, digits, \"_\": rawdata/objects/gmv/<name>, rawdata/levels/<name>.level"
        },
        "cell": {
          "label": "Cell, m",
          "placeholder": "auto",
          "hint": "Split the geometry into objects (0 — a single object; 32–64 suits maps)"
        },
        "scale": {
          "label": "Scale",
          "hint": "Metres per model unit (X-Ray: 1 unit = 1 m)"
        },
        "instances": {
          "label": "Level objects as references",
          "hint": "Each object model becomes one .object in props, the scene holds references with poses. Uncheck to merge objects into the cell geometry"
        }
      }
    }
  }
};
