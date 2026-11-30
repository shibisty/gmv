// Splinter Cell: Conviction (Ubisoft LEAD, a UE2.5 branch; EPCK .umd containers) — subpath
// `@gmvjs/unreal2/splinter-cell-conviction`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal2Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal2Engine, 'splinter-cell-conviction');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
