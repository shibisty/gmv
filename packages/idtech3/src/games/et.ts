// Wolfenstein: Enemy Territory — subpath `@gmvjs/idtech3/et`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { idtech3Engine } from '../index';

export const engine: EnginePlugin = pickGames(idtech3Engine, 'et');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
