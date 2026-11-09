// Grand Theft Auto: Vice City — подпуть `@gmv/renderware-v3/gtavc`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { renderwareV3Engine } from '../index';

export const engine = pickGames(renderwareV3Engine, 'gtavc');
export const preset = engine.games![0]!;
export default { engine, preset };
