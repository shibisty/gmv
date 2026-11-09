// Unreal Engine 4 (PUBG, ARK, Borderlands 3…) — экспорт PSK/PSA (FModel/UModel) — подпуть `@gmvjs/unreal4/ue4`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { unreal4Engine } from '../index';

export const engine = pickGames(unreal4Engine, 'ue4');
export const preset = engine.games![0]!;
export default { engine, preset };
