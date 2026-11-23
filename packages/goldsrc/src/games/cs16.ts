// Counter-Strike 1.6 (GoldSrc) — subpath `@gmvjs/goldsrc/cs16`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { goldsrcEngine } from '../index';

export const engine: EnginePlugin = pickGames(goldsrcEngine, 'cs16');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
