// Unreal Engine 3 (Gears of War, Mass Effect, BioShock Infinite…) — экспорт PSK/PSA — подпуть `@gmvjs/unreal3/ue3`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { unreal3Engine } from '../index';

export const engine = pickGames(unreal3Engine, 'ue3');
export const preset = engine.games![0]!;
export default { engine, preset };
