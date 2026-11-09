// The Elder Scrolls V: Skyrim (LE) — subpath `@gmvjs/creation1/skyrim`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { creation1Engine } from '../index';

export const engine = pickGames(creation1Engine, 'skyrim');
export const preset = engine.games![0]!;
export default { engine, preset };
