// Metro 2033 Redux (2014) — subpath `@gmvjs/4a/metro2033-redux`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { fourAEngine } from '../index';

export const engine: EnginePlugin = pickGames(fourAEngine, 'metro2033-redux');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
