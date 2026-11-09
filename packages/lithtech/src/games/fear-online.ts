// F.E.A.R. Online (2014) — subpath `@gmvjs/lithtech/fear-online`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { lithtechEngine } from '../index';

export const engine = pickGames(lithtechEngine, 'fear-online');
export const preset = engine.games![0]!;
export default { engine, preset };
