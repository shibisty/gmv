// Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…) — экспорт PSK/PSA — подпуть `@gmv/unreal3/ue3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { unreal3Engine } from '../index';

export const engine = pickGames(unreal3Engine, 'ue3');
export const preset = engine.games![0]!;
export default { engine, preset };
