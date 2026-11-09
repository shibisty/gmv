// BeamNG.drive — подпуть `@gmv/beamng/drive`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { beamngEngine } from '../index';

export const engine = pickGames(beamngEngine, 'beamng');
export const preset = engine.games![0]!;
export default { engine, preset };
