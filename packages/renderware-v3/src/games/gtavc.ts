// Grand Theft Auto: Vice City — subpath `@gmvjs/renderware-v3/gtavc`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { renderwareV3Engine } from '../index';

export const engine = pickGames(renderwareV3Engine, 'gtavc');
export const preset = engine.games![0]!;
export default { engine, preset };
