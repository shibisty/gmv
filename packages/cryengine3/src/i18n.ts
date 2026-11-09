// English texts of the cryengine3 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "CryEngine 3/5",
  "presets": {
    "cryengine": {
      "title": "CryEngine 3/5 (Crysis 2/3, Hunt, KCD…) — .cgf/.cga/.skin, static",
      "hint": "Only the CrCh container with streamed geometry is read natively (LOD0, no skeleton or node transforms); .mtl materials → DDS textures. Checked on synthetic files only.",
      "archiveLabel": "Open .pak (ZIP)…"
    },
    "cryengine-dae": {
      "title": "CryEngine (Far Cry 1, Crysis, MWO, ArcheAge, Star Citizen…) — via Cryengine Converter (Collada)",
      "hint": "Unpack the .pak (it is a ZIP), convert models: cgf-converter <file.cgf> -objectdir <data folder> (Collada with skeleton), then open the data folder with \"Game folder…\" (Textures/…dds are picked up)."
    }
  }
};
