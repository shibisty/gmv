// Black (PlayStation 2, 2006) — subpath `@gmvjs/black/black`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { blackEngine } from '../index';

export const engine: EnginePlugin = pickGames(blackEngine, 'black');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
