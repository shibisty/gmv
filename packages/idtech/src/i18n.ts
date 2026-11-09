// Английские тексты движка idtech (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "quake": {
      "hint": "Open pak0.pak: the palette (gfx/palette.lmp) is taken from it. The skin is embedded in the MDL.",
      "archiveLabel": "Open .pak…"
    },
    "quake2": {
      "hint": "Models from pak0.pak; PCX skins are looked up in the archive. Animations are grouped by frame names.",
      "archiveLabel": "Open .pak…"
    },
    "quake3": {
      "hint": "pk3 = ZIP. TGA/JPG textures by shader name; .shader scripts are not parsed yet.",
      "archiveLabel": "Open .pk3…"
    },
    "doom3": {
      "hint": "pk4 = ZIP. Textures come from .mtr materials, .md5anim animations from the model folder.",
      "archiveLabel": "Open .pk4…"
    },
    "quake4": {
      "hint": "The same MD5 format as Doom 3.",
      "archiveLabel": "Open .pk4…"
    }
  }
};
