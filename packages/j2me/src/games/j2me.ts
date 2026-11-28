// Java ME mobile games — subpath `@gmvjs/j2me/j2me`: the preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { j2meEngine } from '../index';

export const engine: EnginePlugin = pickGames(j2meEngine, 'j2me');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
