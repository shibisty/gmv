// Grand Theft Auto III — подпуть `@gmvjs/renderware-v3/gta3`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { renderwareV3Engine } from '../index';

export const engine = pickGames(renderwareV3Engine, 'gta3');
export const preset = engine.games![0]!;
export default { engine, preset };
