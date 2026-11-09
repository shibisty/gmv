// Quake 4 — MD5 (id Tech 4) — subpath `@gmvjs/idtech4/quake4`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { idtech4Engine } from '../index';

export const engine: EnginePlugin = pickGames(idtech4Engine, 'quake4');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
