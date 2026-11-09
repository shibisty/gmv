// Source: HL2, CS:S, TF2, GMod, L4D, Portal, CS:GO… — подпуть `@gmvjs/source1/hl2`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { source1Engine } from '../index';

export const engine = pickGames(source1Engine, 'source');
export const preset = engine.games![0]!;
export default { engine, preset };
