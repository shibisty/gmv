// The Elder Scrolls V: Skyrim Special Edition — подпуть `@gmv/gamebryo/skyrimse`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { gamebryoEngine } from '../index';

export const engine = pickGames(gamebryoEngine, 'skyrimse');
export const preset = engine.games![0]!;
export default { engine, preset };
