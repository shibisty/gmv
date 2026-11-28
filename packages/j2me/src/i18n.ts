// English texts of the j2me engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Java ME (mobile games)",
  "presets": {
    "j2me": {
      "title": "Java ME (J2ME) — mobile games: jar / jad, M3G models",
      "hint": "Open a .jar (or a .jad next to it): the game is identified from its MIDlet attributes and every M3G (JSR-184) model of the archive is lined up — with textures, skeleton and animations. A single .m3g opens too. Mascot Capsule models (.mbac) are not supported yet."
    }
  }
};
