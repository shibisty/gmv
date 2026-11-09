// Quake 4 — MD5 (id Tech 4) — подпуть `@gmv/idtech/quake4`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { idtechEngine } from '../index';

export const engine = pickGames(idtechEngine, 'quake4');
export const preset = engine.games![0]!;
export default { engine, preset };
