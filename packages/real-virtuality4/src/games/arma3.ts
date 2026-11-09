// Arma 3 — subpath `@gmvjs/real-virtuality4/arma3`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { realVirtuality4Engine } from '../index';

export const engine = pickGames(realVirtuality4Engine, 'arma3');
export const preset = engine.games![0]!;
export default { engine, preset };
