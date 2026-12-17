// Metro: Last Light (2013) — subpath `@gmvjs/4a/last-light`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { fourAEngine } from '../index';

export const engine: EnginePlugin = pickGames(fourAEngine, 'metro-last-light');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
