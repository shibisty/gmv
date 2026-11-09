// Amnesia: The Dark Descent (HPL2) — подпуть `@gmv/hpl/amnesia`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { hplEngine } from '../index';

export const engine = pickGames(hplEngine, 'amnesia');
export const preset = engine.games![0]!;
export default { engine, preset };
