// Export to X-Ray SDK 0.7 — subpath `@gmvjs/xray-v1/sdk`.
import { xrayV1Engine } from '../index';

export { exportXraySdk, type XrayExportOptions, type XrayExportResult, type TextureForExport } from '../index';
/** The "X-Ray SDK 0.7 sources" export option (ExporterPlugin). */
export const exporter = xrayV1Engine.exporters!.find((x) => x.id === 'xray-sdk')!;
export default { exporter };
