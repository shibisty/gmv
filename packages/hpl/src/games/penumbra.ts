// Penumbra: Overture / Black Plague / Requiem (HPL1) — подпуть `@gmv/hpl/penumbra`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { hplEngine } from '../index';

export const engine = pickGames(hplEngine, 'penumbra');
export const preset = engine.games![0]!;
export default { engine, preset };
