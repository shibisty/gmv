// Fallout 3 — subpath `@gmvjs/gamebryo/fo3`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { gamebryoEngine } from '../index';

export const engine = pickGames(gamebryoEngine, 'fo3');
export const preset = engine.games![0]!;
export default { engine, preset };
