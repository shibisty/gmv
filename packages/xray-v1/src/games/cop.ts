// S.T.A.L.K.E.R.: Call of Pripyat — subpath `@gmvjs/xray-v1/cop`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { xrayV1Engine } from '../index';

export const engine = pickGames(xrayV1Engine, 'stalker-cop');
export const preset = engine.games![0]!;
export default { engine, preset };
