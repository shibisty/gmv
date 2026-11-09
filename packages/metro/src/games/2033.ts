// Metro 2033 (2010) — подпуть `@gmv/metro/2033`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { metroEngine } from '../index';

export const engine = pickGames(metroEngine, 'metro2033');
export const preset = engine.games![0]!;
export default { engine, preset };
