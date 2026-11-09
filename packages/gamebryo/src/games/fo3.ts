// Fallout 3 — подпуть `@gmv/gamebryo/fo3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { gamebryoEngine } from '../index';

export const engine = pickGames(gamebryoEngine, 'fo3');
export const preset = engine.games![0]!;
export default { engine, preset };
