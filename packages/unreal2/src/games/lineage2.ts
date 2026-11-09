// Lineage II (Unreal Engine 2) — static meshes, characters and monsters — subpath `@gmvjs/unreal2/lineage2`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal2Engine, 'lineage2');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
