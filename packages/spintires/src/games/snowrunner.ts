// SnowRunner / Expeditions — подпуть `@gmv/spintires/snowrunner`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { spintiresEngine } from '../index';

export const engine = pickGames(spintiresEngine, 'snowrunner');
export const preset = engine.games![0]!;
export default { engine, preset };
