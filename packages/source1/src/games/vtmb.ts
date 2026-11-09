// Vampire: The Masquerade – Bloodlines (Troika Source) — subpath `@gmvjs/source1/vtmb`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { source1Engine } from '../index';

export const engine: EnginePlugin = pickGames(source1Engine, 'vtmb');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
