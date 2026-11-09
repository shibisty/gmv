// Half-Life 1 / Counter-Strike 1.6 (GoldSrc) — подпуть `@gmv/valve/goldsrc`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { valveEngine } from '../index';

export const engine = pickGames(valveEngine, 'goldsrc');
export const preset = engine.games![0]!;
export default { engine, preset };
