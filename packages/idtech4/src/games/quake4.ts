// Quake 4 — MD5 (id Tech 4) — подпуть `@gmv/idtech4/quake4`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { idtech4Engine } from '../index';

export const engine = pickGames(idtech4Engine, 'quake4');
export const preset = engine.games![0]!;
export default { engine, preset };
