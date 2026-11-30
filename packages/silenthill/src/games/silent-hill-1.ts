// Silent Hill (PlayStation, 1999) — subpath `@gmvjs/silenthill/silent-hill-1`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { silentHillEngine } from '../index';

export const engine: EnginePlugin = pickGames(silentHillEngine, 'silent-hill-1');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
