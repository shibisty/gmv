// Source: HL2, CS:S, TF2, GMod, L4D, Portal, CS:GO… — подпуть `@gmv/valve/source`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { valveEngine } from '../index';

export const engine = pickGames(valveEngine, 'source');
export const preset = engine.games![0]!;
export default { engine, preset };
