// @gmvjs/oodle — Oodle decompression for gmv (GPL-3.0-or-later: a port of ooz). Separate from the MIT packages:
// add `oodleEngine` to the registry (or call registerDecompressors) and IoStore/pak readers can read Oodle blocks.
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { oodleDecompress } from './kraken';

export { oodleDecompress, OodleError } from './kraken';

/** An engine with no formats: registers the `oodle` decompressor. */
export const oodleEngine: EnginePlugin = defineEngine({ id: 'oodle', title: 'Oodle (Kraken)', decompressors: { oodle: oodleDecompress } });
