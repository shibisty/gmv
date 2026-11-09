// Grand Theft Auto: San Andreas — subpath `@gmvjs/renderware-v3/gtasa`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { renderwareV3Engine } from '../index';

export const engine = pickGames(renderwareV3Engine, 'gtasa');
export const preset = engine.games![0]!;
export default { engine, preset };
