// Lineage II (Unreal Engine 2) — статика, персонажи и монстры — подпуть `@gmv/unreal/lineage2`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { unrealEngine } from '../index';

export const engine = pickGames(unrealEngine, 'lineage2');
export const preset = engine.games![0]!;
export default { engine, preset };
