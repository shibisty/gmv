// Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…) — PSK/PSA export — subpath `@gmvjs/unreal3/ue3`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal3Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal3Engine, 'ue3');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
