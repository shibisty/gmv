// Splinter Cell: Double Agent multiplayer (Unreal Engine 2.5, SCDA-Online packages v174–275) — subpath
// `@gmvjs/unreal2/splinter-cell-da`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal2Engine, 'splinter-cell-da');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
