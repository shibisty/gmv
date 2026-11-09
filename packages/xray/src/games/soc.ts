// S.T.A.L.K.E.R.: Тень Чернобыля — подпуть `@gmv/xray/soc`: пресет игры и движок только с ней.
import { pickGames } from '@gmv/core/plugin';
import { xrayEngine } from '../index';

export const engine = pickGames(xrayEngine, 'stalker-soc');
export const preset = engine.games![0]!;
export default { engine, preset };
/** Шифрование таблицы файлов gamedata.db* (для тестов и сборки архивов). */
export { socEncode } from '../soc-key';
