// Fallout: New Vegas — subpath `@gmvjs/gamebryo/fnv`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { gamebryoEngine } from '../index';

export const engine = pickGames(gamebryoEngine, 'fnv');
export const preset = engine.games![0]!;
export default { engine, preset };
