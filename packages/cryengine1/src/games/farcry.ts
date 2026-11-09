// Far Cry (CryEngine 1) — .cgf, .cga, characters and animations — subpath `@gmvjs/cryengine1/farcry`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { cryengine1Engine } from '../index';

export const engine = pickGames(cryengine1Engine, 'farcry');
export const preset = engine.games![0]!;
export default { engine, preset };
