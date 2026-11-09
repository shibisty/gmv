// BeamNG.drive — подпуть `@gmvjs/torque3d/beamng`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { torque3dEngine } from '../index';

export const engine = pickGames(torque3dEngine, 'beamng');
export const preset = engine.games![0]!;
export default { engine, preset };
