// Arma 2 / Operation Arrowhead / DayZ Mod — подпуть `@gmv/arma/arma2`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { armaEngine } from '../index';

export const engine = pickGames(armaEngine, 'arma2');
export const preset = engine.games![0]!;
export default { engine, preset };
