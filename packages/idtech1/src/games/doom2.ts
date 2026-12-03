// Doom II / Final Doom — subpath `@gmvjs/idtech1/doom2`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { idtech1Engine } from '../index';

export const engine: EnginePlugin = pickGames(idtech1Engine, 'doom2');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
