// Unreal Engine 1–3 (Unreal, UT, UT2004, Gears…) — экспорт PSK/PSA — подпуть `@gmv/unreal/ue123`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { unrealEngine } from '../index';

export const engine = pickGames(unrealEngine, 'ue123');
export const preset = engine.games![0]!;
export default { engine, preset };
