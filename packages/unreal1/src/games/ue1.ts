// Unreal Engine 1 (Unreal, Unreal Tournament, Deus Ex…) — PSK/PSA export — subpath `@gmvjs/unreal1/ue1`: the game preset and an engine limited to it.
import { pickGames } from '@gmvjs/core/plugin';
import { unreal1Engine } from '../index';

export const engine = pickGames(unreal1Engine, 'ue1');
export const preset = engine.games![0]!;
export default { engine, preset };
