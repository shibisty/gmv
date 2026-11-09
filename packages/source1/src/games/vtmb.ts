// Vampire: The Masquerade – Bloodlines (Troika Source) — подпуть `@gmv/source1/vtmb`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { source1Engine } from '../index';

export const engine = pickGames(source1Engine, 'vtmb');
export const preset = engine.games![0]!;
export default { engine, preset };
