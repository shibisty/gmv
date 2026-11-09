// Amnesia: The Dark Descent (HPL2) — subpath `@gmvjs/hpl2/amnesia`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { hpl2Engine } from '../index';

export const engine: EnginePlugin = pickGames(hpl2Engine, 'amnesia');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
