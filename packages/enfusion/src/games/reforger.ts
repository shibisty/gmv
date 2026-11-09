// Arma Reforger (Enfusion) — subpath `@gmvjs/enfusion/reforger`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { enfusionEngine } from '../index';

export const engine = pickGames(enfusionEngine, 'reforger');
export const preset = engine.games![0]!;
export default { engine, preset };
