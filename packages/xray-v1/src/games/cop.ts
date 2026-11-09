// S.T.A.L.K.E.R.: Call of Pripyat — subpath `@gmvjs/xray-v1/cop`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { xrayV1Engine } from '../index';

export const engine: EnginePlugin = pickGames(xrayV1Engine, 'stalker-cop');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
