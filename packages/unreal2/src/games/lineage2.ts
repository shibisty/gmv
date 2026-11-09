// Lineage II (Unreal Engine 2) — статика, персонажи и монстры — подпуть `@gmvjs/unreal2/lineage2`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine = pickGames(unreal2Engine, 'lineage2');
export const preset = engine.games![0]!;
export default { engine, preset };
