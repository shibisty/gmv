// SnowRunner / Expeditions — subpath `@gmvjs/spintires/snowrunner`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { spintiresEngine } from '../index';

export const engine = pickGames(spintiresEngine, 'snowrunner');
export const preset = engine.games![0]!;
export default { engine, preset };
