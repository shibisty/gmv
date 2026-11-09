// Grand Theft Auto: San Andreas — подпуть `@gmv/renderware-v3/gtasa`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { renderwareV3Engine } from '../index';

export const engine = pickGames(renderwareV3Engine, 'gtasa');
export const preset = engine.games![0]!;
export default { engine, preset };
