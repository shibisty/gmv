// S.T.A.L.K.E.R.: Зов Припяти — подпуть `@gmv/xray/cop`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { xrayEngine } from '../index';

export const engine = pickGames(xrayEngine, 'stalker-cop');
export const preset = engine.games![0]!;
export default { engine, preset };
