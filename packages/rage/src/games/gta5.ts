// GTA V (mods: ydr/ydd/yft/ytd) — subpath `@gmvjs/rage/gta5`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { rageEngine } from '../index';

export const engine: EnginePlugin = pickGames(rageEngine, 'gta5');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
