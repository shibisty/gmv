// Penumbra: Overture / Black Plague / Requiem (HPL1) — subpath `@gmvjs/hpl1/penumbra`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { hpl1Engine } from '../index';

export const engine = pickGames(hpl1Engine, 'penumbra');
export const preset = engine.games![0]!;
export default { engine, preset };
