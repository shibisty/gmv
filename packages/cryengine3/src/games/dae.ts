// CryEngine (Far Cry 1, Crysis, MWO, ArcheAge, Star Citizen…) via Cryengine Converter (Collada) — subpath `@gmvjs/cryengine3/dae`: the game preset and an engine limited to it.
// The preset's format is the `assimp` bridge from another package: also attach `assimpEngine` (`@gmvjs/assimp`).

import { pickGames } from '@gmvjs/core/plugin';
import { cryengine3Engine } from '../index';

export const engine = pickGames(cryengine3Engine, 'cryengine-dae');
export const preset = engine.games![0]!;
export default { engine, preset };
