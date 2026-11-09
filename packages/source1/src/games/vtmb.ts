// Vampire: The Masquerade – Bloodlines (Troika Source) — subpath `@gmvjs/source1/vtmb`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { source1Engine } from '../index';

export const engine = pickGames(source1Engine, 'vtmb');
export const preset = engine.games![0]!;
export default { engine, preset };
