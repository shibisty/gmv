// GTA V (mods: ydr/ydd/yft/ytd) — subpath `@gmvjs/rage/gta5`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { rageEngine } from '../index';

export const engine = pickGames(rageEngine, 'gta5');
export const preset = engine.games![0]!;
export default { engine, preset };
