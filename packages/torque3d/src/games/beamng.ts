// BeamNG.drive — подпуть `@gmv/torque3d/beamng`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { torque3dEngine } from '../index';

export const engine = pickGames(torque3dEngine, 'beamng');
export const preset = engine.games![0]!;
export default { engine, preset };
