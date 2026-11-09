// Arma 2 / Operation Arrowhead / DayZ Mod — подпуть `@gmv/real-virtuality/arma2`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { realVirtualityEngine } from '../index';

export const engine = pickGames(realVirtualityEngine, 'arma2');
export const preset = engine.games![0]!;
export default { engine, preset };
