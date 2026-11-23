// English texts of the source2 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "title": "Source 2 (Valve)",
  "presets": {
    "cs2": {
      "title": "Counter-Strike 2 (Source 2)",
      "hint": "vmdl_c models (meshopt meshes, LOD 0) and maps: open maps/<map>.vpk and pick <map>.vmap_c — world geometry, aggregates and entity models. Materials (vmat_c) and textures (vtex_c: DXT, BC4/5/7) come from pak01_dir.vpk — open the \"Game folder…\" (game/csgo). Lighting: the baked irradiance (BC6H) and the sun with shadows; the sky is a cube (hidden by default). Characters and weapons with skeletons; animations are vnmclip_c clips listed by the model's graphs (read when chosen).",
      "archiveLabel": "Open pak01_dir.vpk (+ parts) and maps/<map>.vpk…"
    },
    "source2": {
      "title": "Source 2: Dota 2, Half-Life: Alyx — via glTF export",
      "hint": "For games other than CS2, export models to glTF/GLB with Source 2 Viewer (ValveResourceFormat) and open them here. vmdl_c files can also be tried directly (the CS2 preset)."
    }
  }
};
