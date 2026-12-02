// DOOM 3 BFG Edition (id Tech 4) — subpath `@gmvjs/idtech4/doom3-bfg`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { idtech4Engine } from '../index';

export const engine: EnginePlugin = pickGames(idtech4Engine, 'doom3-bfg');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
