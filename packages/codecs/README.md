# @gmv/codecs — общие распаковщики

Распаковщики, которыми пользуются несколько движков, но не ядро. Чистые функции над `Uint8Array`, без зависимостей.

| Функция | Алгоритм | Кто использует |
|---|---|---|
| `lzo1xDecompress(src, sp, dst)` | LZO1X | `@gmv/xray` (файлы `.db`), `@gmv/arma` (PBO, ODOL), `@gmv/dunia` (FAT2) |
| `lz4Block(src, sp, ep, dst, dp)`, `lz4Frame(src, size)` | LZ4 (блок и кадр) | `@gmv/gamebryo` (BSA v105), `@gmv/enfusion` (LODы `.xob`) |

Распаковщики одного движка лежат в нём самом: LZHUF — в `@gmv/xray`, QuickLZ — в `@gmv/metro`, JDLZ и EA HUFF — в `@gmv/ea`. Когда такой распаковщик понадобится второму движку, он переезжает сюда.

## Установка

```sh
npm i @gmv/codecs
```

```ts
import { lz4Frame, lzo1xDecompress } from '@gmv/codecs';

const a = lz4Frame(packed, unpackedSize);                 // кадр LZ4 -> Uint8Array
const b = new Uint8Array(unpackedSize);
lzo1xDecompress(packedLzo, 0, b);                          // LZO1X в готовый буфер, возвращает число байт
```

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

- `src/core/codecs/lzo.ts` → `packages/codecs/src/lzo.ts`
- `src/core/codecs/lz4.ts` → `packages/codecs/src/lz4.ts`

Тесты распаковщиков — из `test/arma.test.ts`, `test/dunia.test.ts`, `test/xraydb.test.ts` (части с `core/codecs`).

## Зависимости

Нет.
