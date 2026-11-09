// Unreal Engine 2 (UT2004, Splinter Cell, Postal 2…) — PSK/PSA export — subpath `@gmvjs/unreal2/ue2`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal2Engine, 'ue2');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
