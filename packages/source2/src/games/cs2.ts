// Counter-Strike 2 (Source 2) — subpath `@gmvjs/source2/cs2`: the game preset and an engine limited to it.
// `engines` also carries the VPK archive reader of @gmvjs/source1 (register both: registry.use(...engines)).
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { source1Engine } from '@gmvjs/source1';
import { source2Engine } from '../index';

export const engine: EnginePlugin = pickGames(source2Engine, 'cs2');
export const preset: GamePreset = engine.games![0]!;
/** The CS2 slice plus the VPK reader (a source1 slice without games). */
export const engines: EnginePlugin[] = [pickGames(source1Engine), engine];
export default { engine, preset, engines };
