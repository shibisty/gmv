// CryEngine (Far Cry 1, Crysis, MWO, ArcheAge, Star Citizen…) — через Cryengine Converter (Collada) — подпуть `@gmv/cryengine3/dae`: пресет игры и движок только с ней.
// Формат пресета — мост `assimp` из другого пакета: подключите и `assimpEngine` (`@gmv/assimp`).

import { pickGames } from '@gmv/core/plugin';
import { cryengine3Engine } from '../index';

export const engine = pickGames(cryengine3Engine, 'cryengine-dae');
export const preset = engine.games![0]!;
export default { engine, preset };
