// F.E.A.R. Online (2014) — subpath `@gmvjs/lithtech/fear-online`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { lithtechEngine } from '../index';

export const engine: EnginePlugin = pickGames(lithtechEngine, 'fear-online');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
