// The Elder Scrolls V: Skyrim (LE) — подпуть `@gmv/gamebryo/skyrim`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { gamebryoEngine } from '../index';

export const engine = pickGames(gamebryoEngine, 'skyrim');
export const preset = engine.games![0]!;
export default { engine, preset };
