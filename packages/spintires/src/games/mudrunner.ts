// MudRunner / Spintires — подпуть `@gmvjs/spintires/mudrunner`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { spintiresEngine } from '../index';

export const engine = pickGames(spintiresEngine, 'mudrunner');
export const preset = engine.games![0]!;
export default { engine, preset };
