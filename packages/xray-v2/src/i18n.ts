// English texts of the xray-v2 engine (Russian ones live in the plugins themselves).
import type { EngineTexts } from '@gmvjs/core/plugin';

export const EN: EngineTexts = {
  "presets": {
    "stalker2-2011": {
      "title": "S.T.A.L.K.E.R. 2 (2011 prototype, X-Ray 2.0)",
      "hint": "Open the xr2-dsgn/resources folder (or the whole xr2-dsgn) and choose a model exported/models/…/*.model or a character …/*.skinned_model. Materials come from sources/models, sources/material_instances and sources/materials, textures are .tga from sources/textures (in the leaked archive they exist only as sources: unpack sources/textures entirely or the folders you need). The skeleton is exported/animations/skeletons. Levels are editor projects sources/projects/…/project.xprj (models, composites from sources/library, terrain/*.terr)."
    }
  }
};
