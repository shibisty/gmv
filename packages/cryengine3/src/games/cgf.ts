// CryEngine 3/5 (Crysis 2/3, Hunt, KCD…) — .cgf/.cga/.skin, static — subpath `@gmvjs/cryengine3/cgf`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { cryengine3Engine } from '../index';

export const engine = pickGames(cryengine3Engine, 'cryengine');
export const preset = engine.games![0]!;
export default { engine, preset };
