// Unreal Engine 2 (UT2004, Splinter Cell, Postal 2…) — экспорт PSK/PSA — подпуть `@gmvjs/unreal2/ue2`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine = pickGames(unreal2Engine, 'ue2');
export const preset = engine.games![0]!;
export default { engine, preset };
