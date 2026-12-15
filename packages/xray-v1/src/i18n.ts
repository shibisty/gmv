// English texts of the xray-v1 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "groups": {
    "Билды S.T.A.L.K.E.R.: Тень Чернобыля": "S.T.A.L.K.E.R.: Shadow of Chernobyl builds"
  },
  "presets": {
    "stalker-build-2001": {
      "title": "2001: demos 749, 756, 788",
      "hint": "2001 demos (before the VSS archive): OGF versions 2 and 3, XRLC 4–5 levels (a single level file with its own vertex buffers, TGA/BMP textures from maps or textures). Open the whole build folder — model parts (name#0.ogf…) and textures are found automatically. Skeletons have no bind pose: the model is assembled in the first frame of its idle animation.",
      "archiveLabel": "Open .xrp…"
    },
    "stalker-build-2002": {
      "title": "2002 – early 2003: builds 1096–1465",
      "hint": "The data.xrp / GameData.xrp archive (table and files packed with LZHUF) opens from “Game folder” by itself or with “Open .xrp…”; an unpacked data / GameData folder next to it takes precedence over the archive, as in the game. OGF version 3 (static meshes, hierarchies, skeletons made of name#N.ogf parts with animations inside), XRLC 5, 8 and 9 levels with grass from level.details (heights from the level’s own collision). Skeletons have no bind pose: the model is assembled in the first frame of its idle animation.",
      "archiveLabel": "Open .xrp…"
    },
    "stalker-soc": {
      "title": "S.T.A.L.K.E.R.: Shadow of Chernobyl",
      "hint": "OGF v4. Animations are inside the model or in an external .omf. gamedata.db* archives open through “Game folder” (the file-table key is taken from your game’s bin/XR_3DA.exe) or with “Open .db…” together with XR_3DA.exe; mod .xdb archives and an unpacked gamedata folder open too. External .omf files referenced by a model are attached automatically when the gamedata folder or archives are open; torso animations play together with legs (choose in “Other body parts”). Levels include grass from level.details; SDK sources: .object with skeleton and animations, .skl/.skls.",
      "archiveLabel": "Open .db…"
    },
    "stalker-build-2003": {
      "title": "2003 – 2004: builds 1469–1865",
      "hint": "gamedata.xp0… archives (table — offset, size, packed size; files packed with LZO) open from “Game folder” by themselves or with “Open .xrp…”; an unpacked gamedata next to them takes precedence over the archive. OGF version 3: skeletons from 1580 on have a bind pose from the bones’ IK data and new-style animations (MOTIONS2, body parts), earlier ones are assembled in the first animation frame. XRLC 9–12 levels (DX9 vertex buffers, MU models with matrices) with grass from level.details over level.cform.",
      "archiveLabel": "Open .xrp…"
    },
    "stalker-build-2005": {
      "title": "2004 – 2005: builds 1893–2307",
      "hint": "gamedata.xp0… archives (up to xp10 in 2215) open from “Game folder” by themselves or with “Open .xrp…”. OGF version 4 as in the game: bind pose from IK data, external .omf animations are attached automatically. XRLC 12 levels (a single level file, OGF v4 visuals) and 13–14 (level + level.geom, as in the game) with grass.",
      "archiveLabel": "Open .xrp…"
    },
    "stalker-build-2006": {
      "title": "2006 – 2007: builds 2559–2947",
      "hint": "gamedata.db* archives with an open file table (name, CRC, offset, sizes; files packed with LZO) open from “Game folder” by themselves or with “Open .db…”; an unpacked gamedata next to them takes precedence over the archive. In spring 2007 builds (the stk-mp multiplayer one) the table is already encrypted as in the game: open the whole folder or select bin\\XR_3DA.exe together with the archives. Formats are those of the released game: OGF v4, external .omf, level + level.geom levels with grass.",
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
