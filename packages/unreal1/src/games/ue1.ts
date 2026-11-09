// Unreal Engine 1 (Unreal, Unreal Tournament, Deus Ex…) — экспорт PSK/PSA — подпуть `@gmvjs/unreal1/ue1`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { unreal1Engine } from '../index';

export const engine = pickGames(unreal1Engine, 'ue1');
export const preset = engine.games![0]!;
export default { engine, preset };
