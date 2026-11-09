// Need for Speed III: Hot Pursuit / NFS: High Stakes — автомобили (FCE) — подпуть `@gmv/eagl3/nfs3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { eagl3Engine } from '../index';

export const engine = pickGames(eagl3Engine, 'nfs34');
export const preset = engine.games![0]!;
export default { engine, preset };
