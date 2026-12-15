// @gmvjs/all — every gmv engine; individually: `@gmvjs/xray-v1`, one game: `@gmvjs/xray-v1/cop`.
import type { EnginePlugin } from '@gmvjs/core/plugin';
import { coreEngine } from '@gmvjs/core/builtin';
import { xrayV1Engine } from '@gmvjs/xray-v1';
import { xrayV2Engine } from '@gmvjs/xray-v2';
import { gamebryoEngine } from '@gmvjs/gamebryo';
import { creation1Engine } from '@gmvjs/creation1';
import { renderwareV3Engine } from '@gmvjs/renderware-v3';
import { hpl1Engine } from '@gmvjs/hpl1';
import { hpl2Engine } from '@gmvjs/hpl2';
import { idtech2Engine } from '@gmvjs/idtech2';
import { idtech3Engine } from '@gmvjs/idtech3';
import { idtech4Engine } from '@gmvjs/idtech4';
import { unreal1Engine } from '@gmvjs/unreal1';
import { unreal2Engine } from '@gmvjs/unreal2';
import { unreal3Engine } from '@gmvjs/unreal3';
import { unreal4Engine } from '@gmvjs/unreal4';
import { unreal5Engine } from '@gmvjs/unreal5';
import { goldsrcEngine } from '@gmvjs/goldsrc';
import { source1Engine } from '@gmvjs/source1';
import { source2Engine } from '@gmvjs/source2';
import { iwEngine } from '@gmvjs/iw';
import { fceEngine } from '@gmvjs/fce';
import { eagl4Engine } from '@gmvjs/eagl4';
import { cryengine1Engine } from '@gmvjs/cryengine1';
import { cryengine3Engine } from '@gmvjs/cryengine3';
import { torque3dEngine } from '@gmvjs/torque3d';
import { realVirtuality4Engine } from '@gmvjs/real-virtuality4';
import { realVirtuality3Engine } from '@gmvjs/real-virtuality3';
import { rageEngine } from '@gmvjs/rage';
import { spintiresEngine } from '@gmvjs/spintires';
import { fourAEngine } from '@gmvjs/4a';
import { lithtechEngine } from '@gmvjs/lithtech';
import { vostokEngine } from '@gmvjs/vostok';
import { dunia1Engine } from '@gmvjs/dunia1';
import { enfusionEngine } from '@gmvjs/enfusion';
import { atmosfearEngine } from '@gmvjs/atmosfear';
import { silentHillEngine } from '@gmvjs/silenthill';
import { segaRallyEngine } from '@gmvjs/segarally';
import { wolf3dEngine } from '@gmvjs/wolf3d';
import { idtech1Engine } from '@gmvjs/idtech1';
import { kexEngine } from '@gmvjs/kex';
import { blackEngine } from '@gmvjs/black';
import { j2meEngine } from '@gmvjs/j2me';
import { assimpEngine } from '@gmvjs/assimp';

export { coreEngine, xrayV1Engine, xrayV2Engine, gamebryoEngine, creation1Engine, renderwareV3Engine, hpl1Engine, hpl2Engine, wolf3dEngine, idtech1Engine, idtech2Engine, idtech3Engine, idtech4Engine, kexEngine, unreal1Engine, unreal2Engine, unreal3Engine, unreal4Engine, unreal5Engine, goldsrcEngine, source1Engine, source2Engine, iwEngine, fceEngine, eagl4Engine, cryengine1Engine, cryengine3Engine, torque3dEngine, realVirtuality4Engine, realVirtuality3Engine, rageEngine, spintiresEngine, fourAEngine, lithtechEngine, vostokEngine, dunia1Engine, enfusionEngine, atmosfearEngine, silentHillEngine, segaRallyEngine, blackEngine, j2meEngine, assimpEngine };

/** The order defines the order of presets in the list. */
export const allEngines: readonly EnginePlugin[] = [
  coreEngine, xrayV1Engine, xrayV2Engine, gamebryoEngine, creation1Engine, renderwareV3Engine, hpl1Engine, hpl2Engine, wolf3dEngine, idtech1Engine, idtech2Engine, idtech3Engine, idtech4Engine, kexEngine, unreal1Engine, unreal2Engine, unreal3Engine, unreal4Engine, unreal5Engine, goldsrcEngine, source1Engine, source2Engine, iwEngine, fceEngine, eagl4Engine, cryengine1Engine, cryengine3Engine, torque3dEngine, realVirtuality4Engine, realVirtuality3Engine, rageEngine, spintiresEngine, fourAEngine, lithtechEngine, vostokEngine, dunia1Engine, enfusionEngine, atmosfearEngine, silentHillEngine, segaRallyEngine, blackEngine, j2meEngine, assimpEngine,
];
