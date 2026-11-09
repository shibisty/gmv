// GTA V (моды: ydr/ydd/yft/ytd) — подпуть `@gmv/rage/gta5`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { rageEngine } from '../index';

export const engine = pickGames(rageEngine, 'gta5');
export const preset = engine.games![0]!;
export default { engine, preset };
