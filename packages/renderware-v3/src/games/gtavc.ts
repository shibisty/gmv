// Grand Theft Auto: Vice City — подпуть `@gmvjs/renderware-v3/gtavc`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { renderwareV3Engine } from '../index';

export const engine = pickGames(renderwareV3Engine, 'gtavc');
export const preset = engine.games![0]!;
export default { engine, preset };
