// F.E.A.R. Online (2014) — подпуть `@gmvjs/lithtech/fear-online`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { lithtechEngine } from '../index';

export const engine = pickGames(lithtechEngine, 'fear-online');
export const preset = engine.games![0]!;
export default { engine, preset };
