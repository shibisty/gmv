// Need for Speed III: Hot Pursuit / NFS: High Stakes — автомобили (FCE) — подпуть `@gmvjs/fce/nfs3`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { fceEngine } from '../index';

export const engine = pickGames(fceEngine, 'nfs34');
export const preset = engine.games![0]!;
export default { engine, preset };
