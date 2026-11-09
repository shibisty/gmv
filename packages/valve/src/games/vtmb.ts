// Vampire: The Masquerade – Bloodlines (Troika Source) — подпуть `@gmv/valve/vtmb`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { valveEngine } from '../index';

export const engine = pickGames(valveEngine, 'vtmb');
export const preset = engine.games![0]!;
export default { engine, preset };
