// Far Cry (CryEngine 1) — .cgf, .cga, персонажи и анимации — подпуть `@gmv/cryengine/farcry`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { cryengineEngine } from '../index';

export const engine = pickGames(cryengineEngine, 'farcry');
export const preset = engine.games![0]!;
export default { engine, preset };
