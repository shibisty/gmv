// Doom 3 — MD5 (id Tech 4) — подпуть `@gmv/idtech/doom3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { idtechEngine } from '../index';

export const engine = pickGames(idtechEngine, 'doom3');
export const preset = engine.games![0]!;
export default { engine, preset };
