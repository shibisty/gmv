// Half-Life 1 / Counter-Strike 1.6 (GoldSrc) — подпуть `@gmv/goldsrc/hl1`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { goldsrcEngine } from '../index';

export const engine = pickGames(goldsrcEngine, 'goldsrc');
export const preset = engine.games![0]!;
export default { engine, preset };
