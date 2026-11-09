// S.T.A.L.K.E.R.: Clear Sky — subpath `@gmvjs/xray-v1/cs`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { xrayV1Engine } from '../index';

export const engine: EnginePlugin = pickGames(xrayV1Engine, 'stalker-cs');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
