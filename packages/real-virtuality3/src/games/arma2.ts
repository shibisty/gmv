// Arma 2 / Operation Arrowhead / DayZ Mod — подпуть `@gmv/real-virtuality3/arma2`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { realVirtuality3Engine } from '../index';

export const engine = pickGames(realVirtuality3Engine, 'arma2');
export const preset = engine.games![0]!;
export default { engine, preset };
