// Call of Duty (CoD4 и новее, Black Ops, MW, Warzone…) — экспорт Cast — подпуть `@gmv/cast/cod`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { castEngine } from '../index';

export const engine = pickGames(castEngine, 'cod');
export const preset = engine.games![0]!;
export default { engine, preset };
