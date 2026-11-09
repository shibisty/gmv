// Arma 3 — подпуть `@gmv/real-virtuality4/arma3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { realVirtuality4Engine } from '../index';

export const engine = pickGames(realVirtuality4Engine, 'arma3');
export const preset = engine.games![0]!;
export default { engine, preset };
