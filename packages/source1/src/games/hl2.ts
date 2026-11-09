// Source: HL2, CS:S, TF2, GMod, L4D, Portal, CS:GO… — subpath `@gmvjs/source1/hl2`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { source1Engine } from '../index';

export const engine: EnginePlugin = pickGames(source1Engine, 'source');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
