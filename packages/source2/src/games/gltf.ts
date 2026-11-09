// Source 2: Dota 2, CS2, Half-Life: Alyx via glTF export — subpath `@gmvjs/source2/gltf`: the game preset and an engine limited to it (the format comes from @gmvjs/assimp).
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { source2Engine } from '../index';

export const engine: EnginePlugin = pickGames(source2Engine, 'source2');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
