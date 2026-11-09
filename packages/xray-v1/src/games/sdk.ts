// Выгрузка в X-Ray SDK 0.7 — подпуть `@gmvjs/xray-v1/sdk`.
import { xrayV1Engine } from '../index';

export { exportXraySdk, type XrayExportOptions, type XrayExportResult, type TextureForExport } from '../index';
/** Вариант выгрузки «исходники X-Ray SDK 0.7» (ExporterPlugin). */
export const exporter = xrayV1Engine.exporters!.find((x) => x.id === 'xray-sdk')!;
export default { exporter };
