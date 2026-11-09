// Source 2: Dota 2, CS2, Half-Life: Alyx — через экспорт glTF — подпуть `@gmv/valve/source2`: пресет игры и движок только с ней.
// Формат пресета — мост `assimp` из другого пакета: подключите и `assimpEngine` (`@gmv/assimp`).

import { pickGames } from '@gmv/core/plugin';
import { valveEngine } from '../index';

export const engine = pickGames(valveEngine, 'source2');
export const preset = engine.games![0]!;
export default { engine, preset };
