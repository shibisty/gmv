// English texts of the silenthill engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Silent Hill (PlayStation)",
  "presets": {
    "silent-hill-1": {
      "title": "Silent Hill (PlayStation, 1999) — straight from the disc image",
      "hint": "Open the PlayStation disc image (.bin of a .cue, .img or .iso) with “Open disc image…”: the ISO 9660 file system is read straight from the image and the SILENT. archive is attached automatically — its file table is taken from the executable SLUS_007.07. Characters and monsters are CHARA/*.ilm: model parts per bone, the texture CHARA/<name>.tim (a palette per polygon), skeleton and animation ANIM/<name>.anm (Harry — ANIM/HB_BASE.anm); the animation frames form one timeline — the game cuts them into clips with tables in its code.",
      "archiveLabel": "Open disc image (.bin / .img / .iso)…"
    }
  }
};
