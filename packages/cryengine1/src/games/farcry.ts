// Far Cry (CryEngine 1) — .cgf, .cga, characters and animations — subpath `@gmvjs/cryengine1/farcry`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { cryengine1Engine } from '../index';

export const engine: EnginePlugin = pickGames(cryengine1Engine, 'farcry');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
