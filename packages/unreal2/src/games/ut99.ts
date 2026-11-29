// Unreal Tournament (UT99, Unreal Engine 1) — subpath `@gmvjs/unreal2/ut99`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal2Engine, 'ut99');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
