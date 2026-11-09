// Far Cry 2 (2008) — подпуть `@gmvjs/dunia1/farcry2`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { dunia1Engine } from '../index';

export const engine = pickGames(dunia1Engine, 'farcry2');
export const preset = engine.games![0]!;
export default { engine, preset };
