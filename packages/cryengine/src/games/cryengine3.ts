// CryEngine 3/5 (Crysis 2/3, Hunt, KCD…) — .cgf/.cga/.skin, статика — подпуть `@gmv/cryengine/cryengine3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { cryengineEngine } from '../index';

export const engine = pickGames(cryengineEngine, 'cryengine');
export const preset = engine.games![0]!;
export default { engine, preset };
