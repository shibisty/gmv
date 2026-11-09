// Английские тексты движка unreal (русские — в самих плагинах).
import type { EngineTexts } from '@gmv/core/plugin';

export const EN: EngineTexts = {
  "title": "Unreal Engine (ActorX export)",
  "presets": {
    "lineage2": {
      "title": "Lineage II (Unreal Engine 2) — static meshes, characters and monsters",
      "hint": "Open “Game folder” (the client folder with StaticMeshes, Animations, Textures, SysTextures) — the packages are decrypted and attached automatically. Static meshes are StaticMesh objects from .usx, characters and monsters are SkeletalMesh objects from .ukx with the animations of their package; textures and materials (Shader, FinalBlend) come from .utx. Maps MAPS/xx_yy.unr show the terrain with its layers and every StaticMeshActor (meshes and textures come from the open packages). Lineage2Ver111/121 encryption is supported (Prelude, C1–C4); the RSA of later chronicles (Ver41x) is not.",
      "archiveLabel": "Open packages…"
    },
    "ue123": {
      "title": "Unreal Engine 1–3 (Unreal, UT, UT2004, Gears…) — PSK/PSA export",
      "hint": "Export the model with UModel (UEViewer) to PSK/PSKX (+ PSA for animations, textures as TGA/PNG) and open the export folder with \"Game folder\". Native .upk/.u are not read yet."
    },
    "ue45": {
      "title": "Unreal Engine 4–5 — PSK/PSA export (FModel/UModel)",
      "hint": "FModel/UModel: export to PSK/PSKX/PSA and textures to PNG. Open glTF from FModel via \"Formats (assimp) → glTF\". Native .pak/.uasset are not read yet."
    }
  }
};
