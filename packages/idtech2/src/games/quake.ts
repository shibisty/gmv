// Quake (id Tech 2) — MDL — subpath `@gmvjs/idtech2/quake`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { idtech2Engine } from '../index';

export const engine: EnginePlugin = pickGames(idtech2Engine, 'quake');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
