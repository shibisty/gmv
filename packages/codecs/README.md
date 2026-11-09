# @gmv/codecs — общие распаковщики

Распаковщики, которыми пользуются несколько движков, но не ядро. Чистые функции над `Uint8Array`, без зависимостей.

| Функция | Алгоритм | Кто использует |
|---|---|---|
| `lzo1xDecompress(src, sp, dst)` | LZO1X | `@gmv/xray-v1` (файлы `.db`), `@gmv/real-virtuality3` (PBO, ODOL), `@gmv/dunia1` (FAT2) |
| `lz4Block(src, sp, ep, dst, dp)`, `lz4Frame(src, size)` | LZ4 (блок и кадр) | `@gmv/gamebryo` (BSA v105), `@gmv/enfusion` (LODы `.xob`) |

Распаковщики одного движка лежат в нём самом: LZHUF — в `@gmv/xray-v1`, QuickLZ — в `@gmv/4a`, JDLZ и EA HUFF — в `@gmv/eagl4`. Когда такой распаковщик понадобится второму движку, он переезжает сюда.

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

## Зависимости

Нет.

## Лицензия

MIT
