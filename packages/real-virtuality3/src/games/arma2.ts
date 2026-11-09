// Arma 2 / Operation Arrowhead / DayZ Mod — subpath `@gmvjs/real-virtuality3/arma2`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { realVirtuality3Engine } from '../index';

export const engine: EnginePlugin = pickGames(realVirtuality3Engine, 'arma2');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
