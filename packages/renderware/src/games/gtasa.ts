// Grand Theft Auto: San Andreas — подпуть `@gmv/renderware/gtasa`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { renderwareEngine } from '../index';

export const engine = pickGames(renderwareEngine, 'gtasa');
export const preset = engine.games![0]!;
export default { engine, preset };
