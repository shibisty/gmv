// @gmv/all — все движки gmv; по отдельности: `@gmv/xray`, одна игра — `@gmv/xray/cop`.
import type { EnginePlugin } from '@gmv/core/plugin';
import { coreEngine } from '@gmv/core/builtin';
import { xrayEngine } from '@gmv/xray';
import { gamebryoEngine } from '@gmv/gamebryo';
import { creationEngine } from '@gmv/creation';
import { renderwareEngine } from '@gmv/renderware';
import { hplEngine } from '@gmv/hpl';
import { idtechEngine } from '@gmv/idtech';
import { unrealEngine } from '@gmv/unreal';
import { goldsrcEngine } from '@gmv/goldsrc';
import { sourceEngine } from '@gmv/source';
import { source2Engine } from '@gmv/source2';
import { iwEngine } from '@gmv/iw';
import { eagl3Engine } from '@gmv/eagl3';
import { eagl4Engine } from '@gmv/eagl4';
import { cryengineEngine } from '@gmv/cryengine';
import { torque3dEngine } from '@gmv/torque3d';
import { realVirtualityEngine } from '@gmv/real-virtuality';
import { rageEngine } from '@gmv/rage';
import { spintiresEngine } from '@gmv/spintires';
import { fourAEngine } from '@gmv/4a';
import { lithtechEngine } from '@gmv/lithtech';
import { vostokEngine } from '@gmv/vostok';
import { duniaEngine } from '@gmv/dunia';
import { enfusionEngine } from '@gmv/enfusion';
import { assimpEngine } from '@gmv/assimp';

export { coreEngine, xrayEngine, gamebryoEngine, creationEngine, renderwareEngine, hplEngine, idtechEngine, unrealEngine, goldsrcEngine, sourceEngine, source2Engine, iwEngine, eagl3Engine, eagl4Engine, cryengineEngine, torque3dEngine, realVirtualityEngine, rageEngine, spintiresEngine, fourAEngine, lithtechEngine, vostokEngine, duniaEngine, enfusionEngine, assimpEngine };

/** Порядок задаёт порядок пресетов в списке. */
export const allEngines: readonly EnginePlugin[] = [
  coreEngine, xrayEngine, gamebryoEngine, creationEngine, renderwareEngine, hplEngine, idtechEngine, unrealEngine, goldsrcEngine, sourceEngine, source2Engine, iwEngine, eagl3Engine, eagl4Engine, cryengineEngine, torque3dEngine, realVirtualityEngine, rageEngine, spintiresEngine, fourAEngine, lithtechEngine, vostokEngine, duniaEngine, enfusionEngine, assimpEngine,
];
