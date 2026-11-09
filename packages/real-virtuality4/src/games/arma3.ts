// Arma 3 — subpath `@gmvjs/real-virtuality4/arma3`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { realVirtuality4Engine } from '../index';

export const engine: EnginePlugin = pickGames(realVirtuality4Engine, 'arma3');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
