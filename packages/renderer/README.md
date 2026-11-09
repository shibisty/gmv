# @gmvjs/renderer — WebGL2-рендерер и просмотрщик

Показывает модели `@gmvjs/core` в браузере на WebGL2. Из DOM нужен только `<canvas>`. Умеет:

- скининг в вершинном шейдере;
- карты нормалей и PBR;
- запечённое освещение уровней, в том числе карты рельефа Source;
- слои ландшафта;
- воду и стекло с отражением и преломлением;
- отсечение больших уровней по клеткам;
- выбор объектов лучом.

## Установка

```sh
npm i @gmvjs/core @gmvjs/renderer
```

## Подключение

```ts
import { createRegistry, ViewerSession } from '@gmvjs/core';
import { ModelViewer } from '@gmvjs/renderer';
import { source1Engine } from '@gmvjs/source1';

const viewer = new ModelViewer(canvas); // камера-орбита, мышь и клавиатура, цикл кадров
const session = new ViewerSession(createRegistry([source1Engine]), 'vtmb');
session.on('model', async ({ model }) => {
  viewer.setModel(model);
  await Promise.all(model.meshes.map(async (_, i) => {
    const t = await session.resolveTexture(i);
    if (t.image) viewer.setTexture(i, t.image);
    const n = await session.resolveNormal(i, t.source);
    viewer.setNormalMap(i, n.image, n.packing);
  }));
});
viewer.start();
```

`viewer.options` — флажки показа (`DrawOptions`):
- текстуры, каркас, скелет, сетка;
- нормали и их отладочный показ, PBR;
- карта освещения и её яркость, `bumpLightmap`;
- `screenFx` (вода и стекло);
- срез сверху `clipY`, дальность прорисовки.

## Что внутри

| Модуль | Назначение |
|---|---|
| `Renderer` | WebGL2: программы, буферы мешей, текстуры, кости в float-текстуре. Проходы кадра: отражение воды, сцена в MSAA-буфер, снимок с глубиной, вода и стекло |
| `ModelViewer` | связка рендерера, камеры и воспроизведения анимаций (`state`). Ввод: орбита, полёт WASD, выбор, перемещение и поворот объектов |
| `OrbitCamera` | орбита и полёт |
| `cull` | клетки отсечения для мешей уровня, проверка рамок по пирамиде видимости |
| `mat4` | матрицы column-major |
| `DARK_THEME`, `LIGHT_THEME` | цвета фона, сетки, скелета |

## Зависимости

- `@gmvjs/core` — типы модели, касательные (`computeTangents`), выбор лучом (`pickRay`)

## Лицензия

MIT
