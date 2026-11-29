// Unreal Tournament 3 (Unreal Engine 3) — subpath `@gmvjs/unreal3/ut3`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal3Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal3Engine, 'ut3');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
