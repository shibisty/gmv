// Splinter Cell (Unreal Engine 2, packages v100 / licensee 17) — subpath `@gmvjs/unreal2/splinter-cell`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal2Engine, 'splinter-cell');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
