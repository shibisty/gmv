// Arma 2 / Operation Arrowhead / DayZ Mod — подпуть `@gmvjs/real-virtuality3/arma2`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { realVirtuality3Engine } from '../index';

export const engine = pickGames(realVirtuality3Engine, 'arma2');
export const preset = engine.games![0]!;
export default { engine, preset };
