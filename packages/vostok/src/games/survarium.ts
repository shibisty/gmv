// Survarium (2015) — подпуть `@gmv/vostok/survarium`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { vostokEngine } from '../index';

export const engine = pickGames(vostokEngine, 'survarium');
export const preset = engine.games![0]!;
export default { engine, preset };
