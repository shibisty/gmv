// S.T.A.L.K.E.R.: Чистое небо — подпуть `@gmvjs/xray-v1/cs`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { xrayV1Engine } from '../index';

export const engine = pickGames(xrayV1Engine, 'stalker-cs');
export const preset = engine.games![0]!;
export default { engine, preset };
