// S.T.A.L.K.E.R.: Shadow of Chernobyl — subpath `@gmvjs/xray-v1/soc`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { xrayV1Engine } from '../index';

export const engine: EnginePlugin = pickGames(xrayV1Engine, 'stalker-soc');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
/** Encryption of the gamedata.db* file table (for tests and building archives). */
export { socEncode } from '../soc-key';
