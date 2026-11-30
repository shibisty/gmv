// Silent Hill: Downpour (Unreal Engine 3, Xbox 360) — subpath `@gmvjs/unreal3/silent-hill-downpour`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal3Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal3Engine, 'silent-hill-downpour');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
