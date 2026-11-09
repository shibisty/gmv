// Quake (id Tech 2) — MDL — subpath `@gmvjs/idtech2/quake`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { idtech2Engine } from '../index';

export const engine = pickGames(idtech2Engine, 'quake');
export const preset = engine.games![0]!;
export default { engine, preset };
