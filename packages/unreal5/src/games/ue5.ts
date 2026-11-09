// Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…) — PSK/PSA export (FModel) — subpath `@gmvjs/unreal5/ue5`: the game preset and an engine limited to it.
import { pickGames, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { unreal5Engine } from '../index';

export const engine: EnginePlugin = pickGames(unreal5Engine, 'ue5');
export const preset: GamePreset = engine.games![0]!;
export default { engine, preset };
