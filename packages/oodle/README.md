# @gmvjs/oodle — Oodle Kraken decompressor (GPL-3.0)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

A TypeScript port of the Kraken decoder from [ooz](https://github.com/powzix/ooz) (© Powzix, GPL-3.0). Oodle compresses the
IoStore containers (`.utoc/.ucas`) and `.pak` files of Unreal Engine 4.27/5 games (S.T.A.L.K.E.R. 2 and others).

**Licence: GPL-3.0-or-later**, unlike the other gmv packages (MIT). It is a separate package so that the MIT packages
do not depend on it: a project that adds it to its bundle is distributed under GPL-3.0 as a whole.

Supported: Kraken (by far the most common codec in UE games). Not yet: Mermaid, Selkie, Leviathan, LZNA, BitKnit — they throw
an `OodleError` naming the codec.

## Installation

```sh
npm i @gmvjs/oodle
```

## Usage

```ts
import { createRegistry } from '@gmvjs/core';
import { unreal5Engine } from '@gmvjs/unreal5';
import { oodleEngine, oodleDecompress } from '@gmvjs/oodle';

const registry = createRegistry([unreal5Engine, oodleEngine]); // IoStore readers find the 'oodle' decompressor by name
const raw = oodleDecompress(block, uncompressedSize);           // or call it directly
```

`oodleDecompress(src, size)` returns exactly `size` bytes or throws `OodleError`. The output buffer is the whole
stream, so matches may reach back into earlier 256 KB blocks (as in the reference decoder).

## Checks

- The ooz test set (Silesia corpus compressed with Kraken): `OOZ_TESTDATA=/path/to/ooz/testdata npx vitest run packages/oodle`
  (the files are not in the repository).
- S.T.A.L.K.E.R. 2 IoStore chunks decoded with it match their BLAKE3 hashes from the `.utoc`.
