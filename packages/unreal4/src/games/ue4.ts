// Unreal Engine 4 (PUBG, ARK, Borderlands 3…) — PSK/PSA export (FModel/UModel) — subpath `@gmvjs/unreal4/ue4`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal4Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal4Engine, 'ue4');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
