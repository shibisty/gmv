// Survarium (2015) — subpath `@gmvjs/vostok/survarium`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { vostokEngine } from '../index';

export const engine = pickGames(vostokEngine, 'survarium');
export const preset = engine.games![0]!;
export default { engine, preset };
