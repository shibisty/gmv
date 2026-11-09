// The Elder Scrolls V: Skyrim Special Edition — подпуть `@gmv/creation/skyrimse`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { creationEngine } from '../index';

export const engine = pickGames(creationEngine, 'skyrimse');
export const preset = engine.games![0]!;
export default { engine, preset };
