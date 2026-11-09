// Amnesia: A Machine for Pigs (HPL2) — подпуть `@gmv/hpl/amfp`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { hplEngine } from '../index';

export const engine = pickGames(hplEngine, 'amfp');
export const preset = engine.games![0]!;
export default { engine, preset };
