// Grand Theft Auto: San Andreas — subpath `@gmvjs/renderware-v3/gtasa`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { renderwareV3Engine } from '../index';

export const engine: EnginePlugin = pickGames(renderwareV3Engine, 'gtasa');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
