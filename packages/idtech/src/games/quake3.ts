// Quake III Arena — MD3 — подпуть `@gmv/idtech/quake3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { idtechEngine } from '../index';

export const engine = pickGames(idtechEngine, 'quake3');
export const preset = engine.games![0]!;
export default { engine, preset };
