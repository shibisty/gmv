// MudRunner / Spintires — subpath `@gmvjs/spintires/mudrunner`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { spintiresEngine } from '../index';

export const engine = pickGames(spintiresEngine, 'mudrunner');
export const preset = engine.games![0]!;
export default { engine, preset };
