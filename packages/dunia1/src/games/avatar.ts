// James Cameron's Avatar: The Game (2009) — subpath `@gmvjs/dunia1/avatar`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { dunia1Engine } from '../index';

export const engine: EnginePlugin = pickGames(dunia1Engine, 'avatar');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
