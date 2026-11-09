// @gmv/all — все движки gmv; по отдельности: `@gmv/xray`, одна игра — `@gmv/xray/cop`.
import type { EnginePlugin } from '@gmv/core/plugin';
import { coreEngine } from '@gmv/core/builtin';
import { xrayEngine } from '@gmv/xray';
import { gamebryoEngine } from '@gmv/gamebryo';
import { renderwareEngine } from '@gmv/renderware';
import { hplEngine } from '@gmv/hpl';
import { idtechEngine } from '@gmv/idtech';
import { unrealEngine } from '@gmv/unreal';
import { valveEngine } from '@gmv/valve';
import { castEngine } from '@gmv/cast';
import { eaEngine } from '@gmv/ea';
import { cryengineEngine } from '@gmv/cryengine';
import { beamngEngine } from '@gmv/beamng';
import { armaEngine } from '@gmv/arma';
import { rageEngine } from '@gmv/rage';
import { spintiresEngine } from '@gmv/spintires';
import { metroEngine } from '@gmv/metro';
import { lithtechEngine } from '@gmv/lithtech';
import { vostokEngine } from '@gmv/vostok';
import { duniaEngine } from '@gmv/dunia';
import { enfusionEngine } from '@gmv/enfusion';
import { assimpEngine } from '@gmv/assimp';

export { coreEngine, xrayEngine, gamebryoEngine, renderwareEngine, hplEngine, idtechEngine, unrealEngine, valveEngine, castEngine, eaEngine, cryengineEngine, beamngEngine, armaEngine, rageEngine, spintiresEngine, metroEngine, lithtechEngine, vostokEngine, duniaEngine, enfusionEngine, assimpEngine };

/** Порядок задаёт порядок пресетов в списке. */
export const allEngines: readonly EnginePlugin[] = [
  coreEngine, xrayEngine, gamebryoEngine, renderwareEngine, hplEngine, idtechEngine, unrealEngine, valveEngine, castEngine, eaEngine, cryengineEngine, beamngEngine, armaEngine, rageEngine, spintiresEngine, metroEngine, lithtechEngine, vostokEngine, duniaEngine, enfusionEngine, assimpEngine,
];
