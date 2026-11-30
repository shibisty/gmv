// Splinter Cell: Chaos Theory (Unreal Engine 2.5, packages v100 / licensee 117–124, System/dynamic-pc.umd) — subpath
// `@gmvjs/unreal2/splinter-cell-ct`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal2Engine, 'splinter-cell-ct');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
