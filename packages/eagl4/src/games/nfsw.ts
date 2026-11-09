// Need for Speed: World (Black Box) — машины и город — подпуть `@gmv/eagl4/nfsw`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { eagl4Engine } from '../index';

export const engine = pickGames(eagl4Engine, 'nfsworld');
export const preset = engine.games![0]!;
export default { engine, preset };
