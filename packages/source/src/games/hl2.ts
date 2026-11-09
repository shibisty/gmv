// Source: HL2, CS:S, TF2, GMod, L4D, Portal, CS:GO… — подпуть `@gmv/source/hl2`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { sourceEngine } from '../index';

export const engine = pickGames(sourceEngine, 'source');
export const preset = engine.games![0]!;
export default { engine, preset };
