// Quake III Arena — MD3 — subpath `@gmvjs/idtech3/quake3`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { idtech3Engine } from '../index';

export const engine: EnginePlugin = pickGames(idtech3Engine, 'quake3');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
