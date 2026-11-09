// Grand Theft Auto: Vice City — подпуть `@gmv/renderware/gtavc`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { renderwareEngine } from '../index';

export const engine = pickGames(renderwareEngine, 'gtavc');
export const preset = engine.games![0]!;
export default { engine, preset };
