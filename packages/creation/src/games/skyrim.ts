// The Elder Scrolls V: Skyrim (LE) — подпуть `@gmv/creation/skyrim`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { creationEngine } from '../index';

export const engine = pickGames(creationEngine, 'skyrim');
export const preset = engine.games![0]!;
export default { engine, preset };
