// Early builds of S.T.A.L.K.E.R.: Shadow of Chernobyl, era 2003 – 2004 (group «Билды S.T.A.L.K.E.R.: Тень Чернобыля») —
// subpath `@gmvjs/xray-v1/build-2003`: the preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { xrayV1Engine } from '../index';

export const engine: EnginePlugin = pickGames(xrayV1Engine, 'stalker-build-2003');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
