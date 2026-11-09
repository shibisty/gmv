// MudRunner / Spintires — подпуть `@gmv/spintires/mudrunner`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { spintiresEngine } from '../index';

export const engine = pickGames(spintiresEngine, 'mudrunner');
export const preset = engine.games![0]!;
export default { engine, preset };
