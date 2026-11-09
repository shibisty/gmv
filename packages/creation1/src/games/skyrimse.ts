// The Elder Scrolls V: Skyrim Special Edition — подпуть `@gmv/creation1/skyrimse`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { creation1Engine } from '../index';

export const engine = pickGames(creation1Engine, 'skyrimse');
export const preset = engine.games![0]!;
export default { engine, preset };
