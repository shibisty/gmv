// Call of Duty (CoD4 и новее, Black Ops, MW, Warzone…) — экспорт Cast — подпуть `@gmv/iw/cod`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { iwEngine } from '../index';

export const engine = pickGames(iwEngine, 'cod');
export const preset = engine.games![0]!;
export default { engine, preset };
