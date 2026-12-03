// Wolfenstein 3D — subpath `@gmvjs/wolf3d/wolf3d`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { wolf3dEngine } from '../index';

export const engine: EnginePlugin = pickGames(wolf3dEngine, 'wolf3d');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
