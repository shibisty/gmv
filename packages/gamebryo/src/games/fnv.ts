// Fallout: New Vegas — подпуть `@gmv/gamebryo/fnv`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { gamebryoEngine } from '../index';

export const engine = pickGames(gamebryoEngine, 'fnv');
export const preset = engine.games![0]!;
export default { engine, preset };
