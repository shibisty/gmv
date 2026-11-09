// Call of Duty (CoD4 and later, Black Ops, MW, Warzone…) — Cast export — subpath `@gmvjs/iw/cod`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { iwEngine } from '../index';

export const engine: EnginePlugin = pickGames(iwEngine, 'cod');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
