# @gmv/renderer — WebGL2-рендерер и просмотрщик

Показывает модели `@gmv/core` в браузере на WebGL2. Из DOM нужен только `<canvas>`. Умеет:

- скининг в вершинном шейдере;
- карты нормалей и PBR;
- запечённое освещение уровней, в том числе карты рельефа Source;
- слои ландшафта;
- воду и стекло с отражением и преломлением;
- отсечение больших уровней по клеткам;
- выбор объектов лучом.

## Установка

```sh
npm i @gmv/core @gmv/renderer
```

## Подключение

```ts
import { createRegistry, ViewerSession } from '@gmv/core';
import { ModelViewer } from '@gmv/renderer';
import { valveEngine } from '@gmv/valve';

const viewer = new ModelViewer(canvas); // камера-орбита, мышь и клавиатура, цикл кадров
const session = new ViewerSession(createRegistry([valveEngine]), 'vtmb');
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

## Откуда перенесено (из `packages/gmv`, 09.11.2026)

`src/renderer/**` → `packages/renderer/src/` (6 файлов, ~85 КБ).

Тесты: `test/camera.test.ts`, `test/cull.test.ts`. Проверка в браузере — e2e-тесты расширения.

## Зависимости

- `@gmv/core` — типы модели, касательные (`computeTangents`), выбор лучом (`pickRay`)
