// Arma Reforger (Enfusion) — подпуть `@gmvjs/enfusion/reforger`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { enfusionEngine } from '../index';

export const engine = pickGames(enfusionEngine, 'reforger');
export const preset = engine.games![0]!;
export default { engine, preset };
