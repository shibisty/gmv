// Need for Speed III: Hot Pursuit / NFS: High Stakes — автомобили (FCE) — подпуть `@gmv/fce/nfs3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { fceEngine } from '../index';

export const engine = pickGames(fceEngine, 'nfs34');
export const preset = engine.games![0]!;
export default { engine, preset };
