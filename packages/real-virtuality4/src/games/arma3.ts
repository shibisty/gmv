// Arma 3 — подпуть `@gmvjs/real-virtuality4/arma3`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { realVirtuality4Engine } from '../index';

export const engine = pickGames(realVirtuality4Engine, 'arma3');
export const preset = engine.games![0]!;
export default { engine, preset };
