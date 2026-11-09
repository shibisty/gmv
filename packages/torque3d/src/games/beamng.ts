// BeamNG.drive — subpath `@gmvjs/torque3d/beamng`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { torque3dEngine } from '../index';

export const engine: EnginePlugin = pickGames(torque3dEngine, 'beamng');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
