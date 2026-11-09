// Far Cry 2 (2008) — subpath `@gmvjs/dunia1/farcry2`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { dunia1Engine } from '../index';

export const engine: EnginePlugin = pickGames(dunia1Engine, 'farcry2');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
