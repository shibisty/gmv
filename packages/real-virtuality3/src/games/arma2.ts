// Arma 2 / Operation Arrowhead / DayZ Mod — subpath `@gmvjs/real-virtuality3/arma2`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { realVirtuality3Engine } from '../index';

export const engine = pickGames(realVirtuality3Engine, 'arma2');
export const preset = engine.games![0]!;
export default { engine, preset };
