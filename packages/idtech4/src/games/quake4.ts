// Quake 4 — MD5 (id Tech 4) — подпуть `@gmvjs/idtech4/quake4`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { idtech4Engine } from '../index';

export const engine = pickGames(idtech4Engine, 'quake4');
export const preset = engine.games![0]!;
export default { engine, preset };
