// S.T.A.L.K.E.R. 2 (2011 prototype) — subpath `@gmvjs/xray-v2/stalker2-2011`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { xrayV2Engine } from '../index';

export const engine: EnginePlugin = pickGames(xrayV2Engine, 'stalker2-2011');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
