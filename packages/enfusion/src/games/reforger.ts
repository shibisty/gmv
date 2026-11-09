// Arma Reforger (Enfusion) — subpath `@gmvjs/enfusion/reforger`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { enfusionEngine } from '../index';

export const engine: EnginePlugin = pickGames(enfusionEngine, 'reforger');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
