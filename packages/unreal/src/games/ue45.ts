// Unreal Engine 4–5 — экспорт PSK/PSA (FModel/UModel) — подпуть `@gmv/unreal/ue45`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { unrealEngine } from '../index';

export const engine = pickGames(unrealEngine, 'ue45');
export const preset = engine.games![0]!;
export default { engine, preset };
