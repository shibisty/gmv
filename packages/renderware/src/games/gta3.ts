// Grand Theft Auto III — подпуть `@gmv/renderware/gta3`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { renderwareEngine } from '../index';

export const engine = pickGames(renderwareEngine, 'gta3');
export const preset = engine.games![0]!;
export default { engine, preset };
