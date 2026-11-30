// Sega Rally Championship (PC, 1997) — subpath `@gmvjs/segarally/sega-rally`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { segaRallyEngine } from '../index';

export const engine: EnginePlugin = pickGames(segaRallyEngine, 'sega-rally');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
