// Cryostasis: Sleep of Reason (AtmosFear) — subpath `@gmvjs/atmosfear/cryostasis`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { atmosfearEngine } from '../index';

export const engine: EnginePlugin = pickGames(atmosfearEngine, 'cryostasis');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
