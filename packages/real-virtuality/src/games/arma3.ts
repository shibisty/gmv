// Arma 3 — подпуть `@gmv/real-virtuality/arma3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { realVirtualityEngine } from '../index';

export const engine = pickGames(realVirtualityEngine, 'arma3');
export const preset = engine.games![0]!;
export default { engine, preset };
