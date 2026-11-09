# @gmvjs/collada — быстрый разбор Collada (.dae)

Лёгкий разборщик `.dae` без WASM: геометрия (`triangles`, `polylist`), UV, нормали, материалы и узлы сцены. Нужен там, где assimp избыточен: flexbody машин BeamNG собираются из сотен `.dae`, и каждый должен разбираться быстро и синхронно.

## Установка

```sh
npm i @gmvjs/core @gmvjs/collada
```

```ts
import { parseCollada } from '@gmvjs/collada';

const scene = parseCollada(text);
```

Экспорт: `parseCollada`, типы `ColladaScene`, `ColladaMesh`, `ColladaOptions`.

Это не плагин движка: форматов и пресетов здесь нет. Открыть `.dae` в просмотрщике можно через `@gmvjs/assimp` (полный Collada со скелетами и анимациями).

## Зависимости

- `@gmvjs/core` — типы и геометрия

Кто использует: `@gmvjs/torque3d`.

## Лицензия

MIT
