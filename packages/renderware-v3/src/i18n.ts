// English texts of the renderware-v3 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "gta3": {
      "hint": "DFF + TXD from gta3.img. For IMG v1 select the .img and the .dir with the same name together. Animations (IFP) — later.",
      "archiveLabel": "Open .img (+ .dir for III/VC)…"
    },
    "gtavc": {
      "hint": "DFF + TXD from gta3.img (IMG v1: .img + .dir).",
      "archiveLabel": "Open .img (+ .dir for III/VC)…"
    },
    "gtasa": {
      "hint": "DFF + TXD from gta3.img / player.img (IMG v2, single file). Character skinning is supported.",
      "archiveLabel": "Open .img (+ .dir for III/VC)…"
    }
  }
};
