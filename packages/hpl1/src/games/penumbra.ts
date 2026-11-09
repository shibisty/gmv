// Penumbra: Overture / Black Plague / Requiem (HPL1) — подпуть `@gmvjs/hpl1/penumbra`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { hpl1Engine } from '../index';

export const engine = pickGames(hpl1Engine, 'penumbra');
export const preset = engine.games![0]!;
export default { engine, preset };
