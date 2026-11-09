// S.T.A.L.K.E.R.: Зов Припяти — подпуть `@gmvjs/xray-v1/cop`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { xrayV1Engine } from '../index';

export const engine = pickGames(xrayV1Engine, 'stalker-cop');
export const preset = engine.games![0]!;
export default { engine, preset };
