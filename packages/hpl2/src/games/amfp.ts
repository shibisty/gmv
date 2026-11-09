// Amnesia: A Machine for Pigs (HPL2) — подпуть `@gmvjs/hpl2/amfp`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { hpl2Engine } from '../index';

export const engine = pickGames(hpl2Engine, 'amfp');
export const preset = engine.games![0]!;
export default { engine, preset };
