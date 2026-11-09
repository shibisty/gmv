// Fallout: New Vegas — подпуть `@gmvjs/gamebryo/fnv`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { gamebryoEngine } from '../index';

export const engine = pickGames(gamebryoEngine, 'fnv');
export const preset = engine.games![0]!;
export default { engine, preset };
