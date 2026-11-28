// Return to Castle Wolfenstein — subpath `@gmvjs/idtech3/rtcw`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { idtech3Engine } from '../index';

export const engine: EnginePlugin = pickGames(idtech3Engine, 'rtcw');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
