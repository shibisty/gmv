// @gmv/all — все движки gmv; по отдельности: `@gmv/xray-v1`, одна игра — `@gmv/xray-v1/cop`.
import type { EnginePlugin } from '@gmv/core/plugin';
import { coreEngine } from '@gmv/core/builtin';
import { xrayV1Engine } from '@gmv/xray-v1';
import { gamebryoEngine } from '@gmv/gamebryo';
import { creation1Engine } from '@gmv/creation1';
import { renderwareV3Engine } from '@gmv/renderware-v3';
import { hpl1Engine } from '@gmv/hpl1';
import { hpl2Engine } from '@gmv/hpl2';
import { idtech2Engine } from '@gmv/idtech2';
import { idtech3Engine } from '@gmv/idtech3';
import { idtech4Engine } from '@gmv/idtech4';
import { unreal1Engine } from '@gmv/unreal1';
import { unreal2Engine } from '@gmv/unreal2';
import { unreal3Engine } from '@gmv/unreal3';
import { unreal4Engine } from '@gmv/unreal4';
import { unreal5Engine } from '@gmv/unreal5';
import { goldsrcEngine } from '@gmv/goldsrc';
import { source1Engine } from '@gmv/source1';
import { source2Engine } from '@gmv/source2';
import { iwEngine } from '@gmv/iw';
import { fceEngine } from '@gmv/fce';
import { eagl4Engine } from '@gmv/eagl4';
import { cryengine1Engine } from '@gmv/cryengine1';
import { cryengine3Engine } from '@gmv/cryengine3';
import { torque3dEngine } from '@gmv/torque3d';
import { realVirtuality4Engine } from '@gmv/real-virtuality4';
import { realVirtuality3Engine } from '@gmv/real-virtuality3';
import { rageEngine } from '@gmv/rage';
import { spintiresEngine } from '@gmv/spintires';
import { fourAEngine } from '@gmv/4a';
import { lithtechEngine } from '@gmv/lithtech';
import { vostokEngine } from '@gmv/vostok';
import { dunia1Engine } from '@gmv/dunia1';
import { enfusionEngine } from '@gmv/enfusion';
import { assimpEngine } from '@gmv/assimp';

export { coreEngine, xrayV1Engine, gamebryoEngine, creation1Engine, renderwareV3Engine, hpl1Engine, hpl2Engine, idtech2Engine, idtech3Engine, idtech4Engine, unreal1Engine, unreal2Engine, unreal3Engine, unreal4Engine, unreal5Engine, goldsrcEngine, source1Engine, source2Engine, iwEngine, fceEngine, eagl4Engine, cryengine1Engine, cryengine3Engine, torque3dEngine, realVirtuality4Engine, realVirtuality3Engine, rageEngine, spintiresEngine, fourAEngine, lithtechEngine, vostokEngine, dunia1Engine, enfusionEngine, assimpEngine };

/** Порядок задаёт порядок пресетов в списке. */
export const allEngines: readonly EnginePlugin[] = [
  coreEngine, xrayV1Engine, gamebryoEngine, creation1Engine, renderwareV3Engine, hpl1Engine, hpl2Engine, idtech2Engine, idtech3Engine, idtech4Engine, unreal1Engine, unreal2Engine, unreal3Engine, unreal4Engine, unreal5Engine, goldsrcEngine, source1Engine, source2Engine, iwEngine, fceEngine, eagl4Engine, cryengine1Engine, cryengine3Engine, torque3dEngine, realVirtuality4Engine, realVirtuality3Engine, rageEngine, spintiresEngine, fourAEngine, lithtechEngine, vostokEngine, dunia1Engine, enfusionEngine, assimpEngine,
];
