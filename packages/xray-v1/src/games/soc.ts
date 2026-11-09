// S.T.A.L.K.E.R.: Тень Чернобыля — подпуть `@gmvjs/xray-v1/soc`: пресет игры и движок только с ней.
import { pickGames } from '@gmvjs/core/plugin';
import { xrayV1Engine } from '../index';

export const engine = pickGames(xrayV1Engine, 'stalker-soc');
export const preset = engine.games![0]!;
export default { engine, preset };
/** Шифрование таблицы файлов gamedata.db* (для тестов и сборки архивов). */
export { socEncode } from '../soc-key';
