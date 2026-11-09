// Fallout: New Vegas — subpath `@gmvjs/gamebryo/fnv`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { gamebryoEngine } from '../index';

export const engine: EnginePlugin = pickGames(gamebryoEngine, 'fnv');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
