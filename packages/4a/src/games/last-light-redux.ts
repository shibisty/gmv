// Metro: Last Light Redux (2014) — subpath `@gmvjs/4a/last-light-redux`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { fourAEngine } from '../index';

export const engine: EnginePlugin = pickGames(fourAEngine, 'metro-last-light-redux');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
