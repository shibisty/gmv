// Far Cry (CryEngine 1) — .cgf, .cga, персонажи и анимации — подпуть `@gmv/cryengine1/farcry`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { cryengine1Engine } from '../index';

export const engine = pickGames(cryengine1Engine, 'farcry');
export const preset = engine.games![0]!;
export default { engine, preset };
