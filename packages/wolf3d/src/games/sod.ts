// Spear of Destiny — subpath `@gmvjs/wolf3d/sod`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { wolf3dEngine } from '../index';

export const engine: EnginePlugin = pickGames(wolf3dEngine, 'sod');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
