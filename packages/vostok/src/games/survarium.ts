// Survarium (2015) — subpath `@gmvjs/vostok/survarium`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { vostokEngine } from '../index';

export const engine: EnginePlugin = pickGames(vostokEngine, 'survarium');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
