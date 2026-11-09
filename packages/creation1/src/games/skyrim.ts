// The Elder Scrolls V: Skyrim (LE) — подпуть `@gmvjs/creation1/skyrim`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { creation1Engine } from '../index';

export const engine = pickGames(creation1Engine, 'skyrim');
export const preset = engine.games![0]!;
export default { engine, preset };
