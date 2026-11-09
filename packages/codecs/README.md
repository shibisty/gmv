# @gmvjs/codecs — shared decompressors

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Decompressors used by several engines but not by the core. Pure functions over `Uint8Array`, no dependencies.

| Function | Algorithm | Used by |
|---|---|---|
| `lzo1xDecompress(src, sp, dst)` | LZO1X | `@gmvjs/xray-v1` (`.db` files), `@gmvjs/real-virtuality3` (PBO, ODOL), `@gmvjs/dunia1` (FAT2) |
| `lz4Block(src, sp, ep, dst, dp)`, `lz4Frame(src, size)` | LZ4 (block and frame) | `@gmvjs/gamebryo` (BSA v105), `@gmvjs/enfusion` (`.xob` LODs) |

Decompressors used by a single engine live in that engine: LZHUF in `@gmvjs/xray-v1`, QuickLZ in `@gmvjs/4a`, JDLZ and EA HUFF in `@gmvjs/eagl4`. When a second engine needs one of them, it moves here.

## Installation

```sh
npm i @gmvjs/codecs
```

Deno ([JSR](https://jsr.io/@gmvjs)):

```sh
deno add jsr:@gmvjs/codecs
```

```ts
import { lz4Frame, lzo1xDecompress } from '@gmvjs/codecs';

const a = lz4Frame(packed, unpackedSize);                 // LZ4 frame -> Uint8Array
const b = new Uint8Array(unpackedSize);
lzo1xDecompress(packedLzo, 0, b);                          // LZO1X into a ready buffer, returns the byte count
```

## Dependencies

None.

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
