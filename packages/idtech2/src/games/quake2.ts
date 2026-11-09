// Quake II — MD2 — подпуть `@gmvjs/idtech2/quake2`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { idtech2Engine } from '../index';

export const engine = pickGames(idtech2Engine, 'quake2');
export const preset = engine.games![0]!;
export default { engine, preset };
