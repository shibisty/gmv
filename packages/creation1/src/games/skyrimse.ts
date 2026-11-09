// The Elder Scrolls V: Skyrim Special Edition — subpath `@gmvjs/creation1/skyrimse`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { creation1Engine } from '../index';

export const engine = pickGames(creation1Engine, 'skyrimse');
export const preset = engine.games![0]!;
export default { engine, preset };
