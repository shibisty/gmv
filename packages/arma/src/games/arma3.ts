// Arma 3 — подпуть `@gmv/arma/arma3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { armaEngine } from '../index';

export const engine = pickGames(armaEngine, 'arma3');
export const preset = engine.games![0]!;
export default { engine, preset };
