// The Elder Scrolls V: Skyrim Special Edition — subpath `@gmvjs/creation1/skyrimse`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { creation1Engine } from '../index';

export const engine: EnginePlugin = pickGames(creation1Engine, 'skyrimse');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
