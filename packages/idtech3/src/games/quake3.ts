// Quake III Arena — MD3 — подпуть `@gmv/idtech3/quake3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { idtech3Engine } from '../index';

export const engine = pickGames(idtech3Engine, 'quake3');
export const preset = engine.games![0]!;
export default { engine, preset };
