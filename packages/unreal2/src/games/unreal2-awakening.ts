// Unreal II: The Awakening (Unreal Engine 2) — subpath `@gmvjs/unreal2/unreal2-awakening`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal2Engine, 'unreal2-awakening');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
