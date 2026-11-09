// Quake (id Tech 2) — MDL — подпуть `@gmv/idtech2/quake`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { idtech2Engine } from '../index';

export const engine = pickGames(idtech2Engine, 'quake');
export const preset = engine.games![0]!;
export default { engine, preset };
