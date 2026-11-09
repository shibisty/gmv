// S.T.A.L.K.E.R.: Чистое небо — подпуть `@gmv/xray/cs`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { xrayEngine } from '../index';

export const engine = pickGames(xrayEngine, 'stalker-cs');
export const preset = engine.games![0]!;
export default { engine, preset };
