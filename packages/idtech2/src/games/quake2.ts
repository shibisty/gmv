// Quake II — MD2 — подпуть `@gmv/idtech2/quake2`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { idtech2Engine } from '../index';

export const engine = pickGames(idtech2Engine, 'quake2');
export const preset = engine.games![0]!;
export default { engine, preset };
