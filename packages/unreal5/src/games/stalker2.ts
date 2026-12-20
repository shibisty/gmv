// S.T.A.L.K.E.R. 2: Heart of Chornobyl — native IoStore packages — subpath `@gmvjs/unreal5/stalker2`: the game preset and an
// engine limited to it. Oodle blocks need the decompressor from @gmvjs/oodle (GPL-3.0), registered separately.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal5Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal5Engine, 'stalker2');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
