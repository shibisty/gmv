// Vampire: The Masquerade – Bloodlines (Troika Source) — подпуть `@gmv/source/vtmb`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { sourceEngine } from '../index';

export const engine = pickGames(sourceEngine, 'vtmb');
export const preset = engine.games![0]!;
export default { engine, preset };
