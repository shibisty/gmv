// Need for Speed: World (Black Box) — cars and the city — subpath `@gmvjs/eagl4/nfsw`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { eagl4Engine } from '../index';

export const engine = pickGames(eagl4Engine, 'nfsworld');
export const preset = engine.games![0]!;
export default { engine, preset };
