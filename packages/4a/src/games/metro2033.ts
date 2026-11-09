// Metro 2033 (2010) — подпуть `@gmv/4a/metro2033`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { fourAEngine } from '../index';

export const engine = pickGames(fourAEngine, 'metro2033');
export const preset = engine.games![0]!;
export default { engine, preset };
