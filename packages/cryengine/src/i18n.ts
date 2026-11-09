// Английские тексты движка cryengine (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "farcry": {
      "title": "Far Cry (CryEngine 1) — .cgf, .cga, characters and animations",
      "hint": "Open “Game folder” (FarCry) — the FCData/*.pak archives attach automatically. Models .cgf/.cga come from Objects.pak, textures from Textures*.pak; characters get their animations from the .cal next to the model (hundreds, read on selection). Levels are Levels/<level>/<level>.cry: terrain coloured from level.pak, water, objects, entities with models and vegetation.",
      "archiveLabel": "Open .pak…"
    },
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
