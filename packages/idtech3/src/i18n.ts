// English texts of the idtech3 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "quake3": {
      "title": "Quake III Arena — BSP maps, MD3 models",
      "hint": "Choose \"Game folder\" — baseq3 (or missionpack): pk3 files open by themselves. Maps maps/*.bsp with patches, lighting and textures through the shader scripts scripts/*.shader; items and weapons are MD3.",
      "archiveLabel": "Open .pk3…"
    },
    "rtcw": {
      "title": "Return to Castle Wolfenstein — BSP maps, MDC / MD3",
      "hint": "Choose \"Game folder\" — Main: pk3 files open by themselves. IBSP 47 maps with lighting and shaders, MDC (compressed MD3) and MD3 models. Skeletal MDS is not supported yet.",
      "archiveLabel": "Open .pk3…"
    },
    "et": {
      "title": "Wolfenstein: Enemy Territory — BSP maps, MDC / MD3",
      "hint": "Choose \"Game folder\" — etmain: pk3 files open by themselves. IBSP 47 maps, MDC and MD3 models. Skeletal MDM / MDX are not supported yet.",
      "archiveLabel": "Open .pk3…"
    }
  }
};
