// Quake (id Tech 2) — MDL — подпуть `@gmv/idtech/quake`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { idtechEngine } from '../index';

export const engine = pickGames(idtechEngine, 'quake');
export const preset = engine.games![0]!;
export default { engine, preset };
