// Need for Speed: World (Black Box) — машины и город — подпуть `@gmv/ea/nfsw`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { eaEngine } from '../index';

export const engine = pickGames(eaEngine, 'nfsworld');
export const preset = engine.games![0]!;
export default { engine, preset };
