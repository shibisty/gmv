// Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…) — экспорт PSK/PSA (FModel) — подпуть `@gmvjs/unreal5/ue5`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { unreal5Engine } from '../index';

export const engine = pickGames(unreal5Engine, 'ue5');
export const preset = engine.games![0]!;
export default { engine, preset };
