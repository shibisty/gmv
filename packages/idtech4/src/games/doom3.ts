// Doom 3 — MD5 (id Tech 4) — subpath `@gmvjs/idtech4/doom3`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { idtech4Engine } from '../index';

export const engine = pickGames(idtech4Engine, 'doom3');
export const preset = engine.games![0]!;
export default { engine, preset };
