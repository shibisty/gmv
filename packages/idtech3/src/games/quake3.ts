// Quake III Arena — MD3 — subpath `@gmvjs/idtech3/quake3`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { idtech3Engine } from '../index';

export const engine = pickGames(idtech3Engine, 'quake3');
export const preset = engine.games![0]!;
export default { engine, preset };
