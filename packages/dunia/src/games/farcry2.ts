// Far Cry 2 (2008) — подпуть `@gmv/dunia/farcry2`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { duniaEngine } from '../index';

export const engine = pickGames(duniaEngine, 'farcry2');
export const preset = engine.games![0]!;
export default { engine, preset };
