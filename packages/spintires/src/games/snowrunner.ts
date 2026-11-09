// SnowRunner / Expeditions — subpath `@gmvjs/spintires/snowrunner`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { spintiresEngine } from '../index';

export const engine: EnginePlugin = pickGames(spintiresEngine, 'snowrunner');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
