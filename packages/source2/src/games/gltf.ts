// Source 2: Dota 2, CS2, Half-Life: Alyx — через экспорт glTF — подпуть `@gmvjs/source2/gltf`: пресет игры и движок только с ней (формат — из @gmvjs/assimp).
import { pickGames } from '@gmvjs/core/plugin';
import { source2Engine } from '../index';

export const engine = pickGames(source2Engine, 'source2');
export const preset = engine.games![0]!;
export default { engine, preset };
