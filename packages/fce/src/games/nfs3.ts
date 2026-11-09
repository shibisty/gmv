// Need for Speed III: Hot Pursuit / NFS: High Stakes — cars (FCE) — subpath `@gmvjs/fce/nfs3`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { fceEngine } from '../index';

export const engine: EnginePlugin = pickGames(fceEngine, 'nfs34');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
