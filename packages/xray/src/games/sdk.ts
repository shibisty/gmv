// Выгрузка в X-Ray SDK 0.7 — подпуть `@gmv/xray/sdk`.
import { xrayEngine } from '../index';

export { exportXraySdk, type XrayExportOptions, type XrayExportResult, type TextureForExport } from '../index';
/** Вариант выгрузки «исходники X-Ray SDK 0.7» (ExporterPlugin). */
export const exporter = xrayEngine.exporters!.find((x) => x.id === 'xray-sdk')!;
export default { exporter };
