# Разбивка gmv на пакеты @gmvjs/* и вынос в отдельный репозиторий

Сейчас библиотека — один пакет `gmv` в `ext-mv/packages/gmv`: ядро, 20 движков, рендерер и сборка IIFE в одном `src/` (172 файла, ~1,5 МБ исходников). Цель:

- **Отдельный репозиторий `gmv`** — монорепозиторий пакетов `@gmvjs/*`.
- **Пакеты:** ядро `@gmvjs/core`, служебные пакеты, по пакету на движок, по подпути на игру (`@gmvjs/xray-v1/cop`).
- **Подключение:** браузерное расширение `ext-mv` берёт библиотеку из npm (или через ссылку на рабочую копию во время разработки).

README каждого пакета — в [`packages/`](../packages/), корневой README — [README.md](../README.md).

> Разделы 1–8 описывают разбивку как она шла, со старыми именами пакетов. После неё пакеты переименованы по движкам — см. [§9](#9-перестройка-по-движкам).

## 1. Пакеты

| Пакет | Откуда (`packages/gmv/src/…`) | Файлов | ~КБ | Зависит от |
|---|---|---|---|---|
| `@gmvjs/core` | `index.ts`, `core/**` (кроме уходящего, см. §3) | 29 | 230 | — |
| `@gmvjs/renderer` | `renderer/**` | 6 | 85 | core |
| `@gmvjs/codecs` | `core/codecs/lzo.ts`, `lz4.ts` | 2 | 5 | — |
| `@gmvjs/collada` | `engines/collada/` | 2 | 13 | core |
| `@gmvjs/assimp` | `engines/assimp/` + `apps/extension/scripts/patch-assimp.mjs` | 3 | 12 | core, assimpjs (peer, опц.) |
| `@gmvjs/all` | `engines/index.ts`, `standalone.ts`, `vite.iife.config.ts`, `examples/` | 2 | 2 | всё |
| `@gmvjs/test-utils` (private) | `test/helpers/*` | 7 | — | — |
| `@gmvjs/xray-v1` | `engines/xray/` + `core/codecs/lzhuf.ts`, `core/motions.ts` | 17 | 170 | core, codecs |
| `@gmvjs/enfusion` | `engines/enfusion/` | 10 | 148 | core, codecs |
| `@gmvjs/dunia1` | `engines/dunia/` | 9 | 125 | core, codecs |
| `@gmvjs/ea` | `engines/ea/` + `core/codecs/jdlz.ts`, `eahuff.ts` | 10 | 109 | core |
| `@gmvjs/valve` | `engines/valve/` | 9 | 106 | core; assimp (peer, опц.) |
| `@gmvjs/unreal2` | `engines/unreal/` | 7 | 80 | core |
| `@gmvjs/lithtech` | `engines/lithtech/` | 8 | 69 | core |
| `@gmvjs/metro` | `engines/metro/` + `core/codecs/quicklz.ts` | 9 | 62 | core |
| `@gmvjs/cryengine` | `engines/cryengine/` | 5 | 59 | core; assimp (peer, опц.) |
| `@gmvjs/arma` | `engines/arma/` | 9 | 55 | core, codecs |
| `@gmvjs/vostok` | `engines/vostok/` | 5 | 54 | core |
| `@gmvjs/gamebryo` | `engines/gamebryo/` | 4 | 42 | core, codecs |
| `@gmvjs/spintires` | `engines/spintires/` | 5 | 29 | core |
| `@gmvjs/beamng` | `engines/beamng/` | 3 | 26 | core, collada |
| `@gmvjs/idtech` | `engines/idtech/` | 4 | 24 | core |
| `@gmvjs/rage` | `engines/rage/` (BC4/BC5 уходит в ядро) | 5 | 24 | core |
| `@gmvjs/renderware-v3` | `engines/renderware/` | 5 | 20 | core |
| `@gmvjs/cast` | `engines/cast/` | 2 | 12 | core |
| `@gmvjs/hpl` | `engines/hpl/` | 2 | 2 | core, assimp |

## 2. Подпути игр

Каждый пресет игры становится подпутём пакета своего движка: `src/games/<игра>.ts` → `exports["./<игра>"]`. Это не отдельный npm-пакет: имя вида `@gmvjs/xray-v1/cop` в npm невозможно, но импорт `@gmvjs/xray-v1/cop` работает через поле `exports`.

```ts
// packages/xray-v1/src/games/cop.ts
import { pickGames } from '@gmvjs/core';
import { xrayV1Engine } from '../index';

export const preset = xrayV1Engine.games!.find((g) => g.id === 'stalker-cop')!;
export const engine = pickGames(xrayV1Engine, preset.id);
export default { preset, engine };
```

| Пакет | Подпуть → пресет | Свой код игры |
|---|---|---|
| `@gmvjs/xray-v1` | `soc` → `stalker-soc`, `cs` → `stalker-cs`, `cop` → `stalker-cop`, `sdk` (выгрузка) | `soc`: `soc-key.ts`; `sdk`: `export.ts`, `write-object.ts`, `write-scene.ts` |
| `@gmvjs/gamebryo` | `fo3`, `fnv`, `skyrim`, `skyrimse` | — |
| `@gmvjs/renderware-v3` | `gta3`, `gtavc`, `gtasa` | — |
| `@gmvjs/hpl` | `penumbra`, `amnesia`, `amfp` | — |
| `@gmvjs/idtech` | `quake`, `quake2`, `quake3`, `doom3`, `quake4` | `doom3`, `quake4`: `mtr.ts` |
| `@gmvjs/unreal2` | `lineage2`, `ue123`, `ue45` | `lineage2`: `ue2*.ts`; `ue123`/`ue45`: `psk.ts` |
| `@gmvjs/valve` | `goldsrc`, `source`, `vtmb`, `source2` | `source`: `vpk.ts`; `vtmb`: `vpkTroika.ts`, `tth.ts`, `vtmbanim.ts`, `bsp.ts`; `source2` → формат `assimp` |
| `@gmvjs/cast` | `cod` | — |
| `@gmvjs/ea` | `nfs3` → `nfs34`, `nfsw` → `nfsworld` | `nfs3`: `fce.ts`, `bigf.ts`; `nfsw`: `blackbox.ts`, `nfsgeom.ts`, `nfstrack.ts`, `nfscustom.ts`, JDLZ, EA HUFF |
| `@gmvjs/cryengine` | `farcry`, `cryengine3` → `cryengine`, `dae` → `cryengine-dae` | `farcry`: `cry1.ts`, `fc1level.ts`; `cryengine3`: `cgf.ts`, `mtl.ts`; `dae` → формат `assimp` |
| `@gmvjs/beamng` | `drive` → `beamng` | — |
| `@gmvjs/arma` | `arma3`, `arma2` | — |
| `@gmvjs/rage` | `gta5` | — |
| `@gmvjs/spintires` | `snowrunner`, `mudrunner` | — |
| `@gmvjs/metro` | `2033` → `metro2033` | — |
| `@gmvjs/lithtech` | `fear-online` | — |
| `@gmvjs/vostok` | `survarium` | — |
| `@gmvjs/dunia1` | `farcry2` | — |
| `@gmvjs/enfusion` | `reforger` | — |
| `@gmvjs/assimp` | — (пресеты форматов, без подпутей) | — |

Файлы игр остаются в `src/` пакета движка, а не в `src/games/`. Загрузчики форматов подгружают их через `import()`, так что в сборку приложения попадает только то, что реально открыто. Подпути нужны для API и регистрации, а не для размера бандла.

## 3. Что мешало разделить (этап 1 — сделано 09.11.2026)

| # | Связь | Где | Решение |
|---|---|---|---|
| 1 | Английские тексты всех игр — в общем словаре ядра | `i18n/en.ts` ← `core/i18n.ts` | Поле `EnginePlugin.i18n.en` (`title`, `groups`, `presets`, `exporters`); `presetText` / `engineTitle` / `exporterText` читают из плагинов. Словарь раскладывается по движкам |
| 2 | Тип анимации X-Ray в ядре | `core/types.ts` (`XrayMotion`, `Motion`), `core/motions.ts` (`autoLayers`, `XRAY_FX_PART`) | В ядре — `NodeMotion`, `VertexMotion` и общий `EngineMotion { kind: string }`; `XrayMotion`, `autoLayers`, `XRAY_FX_PART` — в `@gmvjs/xray-v1`. Расширение импортирует их оттуда |
| 3 | Enfusion берёт декодер текстур у RAGE | `engines/enfusion/edds.ts` → `engines/rage/texture.ts` (`decodeBC45`) | `decodeBC45` → `core/images/bc45.ts` |
| 4 | HPL берёт загрузчик у assimp | `engines/hpl/index.ts` → `engines/assimp/runtime.ts` | Публичный `loadWithAssimp` в `@gmvjs/assimp`; `@gmvjs/hpl` зависит от него |
| 5 | BeamNG берёт разбор Collada | `engines/beamng/vehicle.ts` → `engines/collada/collada.ts` | Пакет `@gmvjs/collada` |
| 6 | Пресеты с чужим форматом | `valve/source2`, `cryengine/cryengine-dae` → формат `assimp` | `@gmvjs/assimp` — необязательная peer-зависимость; реестр помечает пресет недоступным, если формата нет |
| 7 | Распаковщики одного движка в ядре | `core/codecs/lzhuf`, `quicklz`, `jdlz`, `eahuff` | Переезжают в свои движки; общие LZO и LZ4 — в `@gmvjs/codecs` |
| 8 | Нет способа взять одну игру движка | — | `pickGames(engine, ...ids)` в ядре: копия движка с выбранными пресетами и только нужными им форматами (архивы и кодеки остаются все) |
| 9 | Тесты импортируют `engines/index` | 13 тестов | Тесты одного движка → `createRegistry([xEngine])`; тесты нескольких движков → `@gmvjs/all` |

Всё это сделано внутри `ext-mv` (09.11.2026, синхронизация arsync20):
- `EnginePlugin.i18n` и `registerTexts` в ядре, словарь `i18n/en.ts` удалён — тексты в `engines/<id>/i18n.ts` и `core/builtin-en.ts`;
- `MotionKinds` в ядре, `XrayMotion`, `autoLayers`, `XRAY_FX_PART` — в `engines/xray/motion.ts` (расширение берёт из `gmv/engines/xray`);
- `core/images/bc45.ts`; распаковщики — по движкам, LZO и LZ4 — в `src/codecs/` (вход `gmv/codecs`);
- HPL и BeamNG берут `assimp` и `collada` только через их входы `index.ts`;
- `pickGames`, `Registry.presetAvailable`, объединение срезов одного движка в реестре;
- подпути игр уже есть: `src/engines/<id>/games/<игра>.ts` (вход `gmv/engines/<id>/games/<игра>`), тест проверяет, что у каждого пресета он есть;
- тесты одного движка работают на `createRegistry([движок])`.

Глубоких импортов между движками больше нет. Проверки: typecheck, 298 тестов, сборка, Firefox lint 0/0, e2e 14.

## 4. Тесты

| Пакет | Тесты |
|---|---|
| core | `core.test.ts`; части `images`, `normals`, `surface`, `scene` без движков |
| renderer | `camera.test.ts`, `cull.test.ts` |
| codecs | части `arma`, `dunia`, `xraydb` с `core/codecs` |
| xray | `xray.test.ts`, `xraydb.test.ts`, `xraysdk.test.ts` |
| valve | `vtmb.test.ts` |
| ea | `blackbox.test.ts`, `nfstrack.test.ts` |
| unreal | `ue2.test.ts` |
| cryengine | `cry1.test.ts` |
| gamebryo, arma, rage, spintires, lithtech, vostok, dunia, enfusion, beamng, assimp | одноимённые `*.test.ts` |
| all (интеграция) | `registry`, `session`, `formats`, `archives`, `metro` (Metro → выгрузка X-Ray SDK); части `normals`, `surface`, `scene`, `images` |

Сейчас: 293 теста. После разбивки число не должно уменьшиться. Корневой `vitest.workspace.ts` запускает все пакеты одной командой.

## 5. Сборка и выпуск

- **Сборка:** `tsc -b` с project references — каждый пакет собирает ESM по файлам (`dist/**/*.js` + `.d.ts`), `import()` сохраняются, бандлер приложения делит код сам. Vite нужен только для `gmv.iife.js` в `@gmvjs/all`.
- **Workspaces:** npm workspaces, как сейчас (pnpm — по желанию). Внутренние зависимости — `workspace:*` / `^0.1.0`.
- **Версии:** changesets в режиме `fixed`, одна версия на все пакеты; первая — `0.1.0`.
- **CI:** `typecheck`, `test`, `build`; публикация по тегу.
- **Перед публикацией:**
  - выбрать лицензию — сейчас её нет ни в одном `package.json`;
  - получить scope `@gmvjs` в npm (см. §8).

## 6. Порядок работ

1. ✅ **В `ext-mv`, без переноса** (сделано 09.11.2026):
   - убрать связи из §3 (i18n в плагины, `XrayMotion` и `autoLayers` в xray, BC4/5 в ядро, `loadWithAssimp`, `pickGames`, распаковщики по движкам);
   - перевести тесты на `createRegistry([...])`.
   - Проверки: typecheck, 293 теста, сборка, e2e расширения.
2. ✅ **Там же разложить `packages/gmv` на `packages/<пакет>`** (сделано 09.11.2026):
   - 26 пакетов в `packages/` (25 публикуемых + `@gmvjs/test-utils`); `packages/gmv` удалён;
   - импорты переписаны автоматически: между пакетами только по имени, глубоких импортов в исходниках нет; тестам можно заглядывать в исходники соседей;
   - `exports` с условием `gmv-source` → `src/*.ts` (для разработки, тестов и сборки расширения) и `types`/`import` → `dist`;
   - `scripts/build-package.mjs` и `build-packages.mjs` собирают каждый пакет отдельно, в порядке зависимостей;
   - расширение и `tools/` перешли на `@gmvjs/*`;
   - проверено: typecheck, 298 тестов, сборка 25 пакетов и расширения, Firefox lint 0/0, e2e 14, `smoke` на образцах VTMB (тот же результат, что до переноса);
   - внешний потребитель: `npm pack` → чистый проект → Node загружает `@gmvjs/core`, `@gmvjs/xray-v1/cop`, `@gmvjs/valve/vtmb`, `@gmvjs/codecs` из `dist`, `.d.ts` проходят tsc со `skipLibCheck: false`, сужение `m.kind === 'xray'` работает.
3. ✅ **Новый репозиторий `gmv` с историей** (сделано 09.11.2026, `C:\OSPanel6\home\gmv`):
   - в копии `ext-mv`: `git filter-repo --path packages/ --path tools/ --path tsconfig.base.json --path vitest.config.ts` — остаётся только библиотека с историей, `apps/extension` в новый репозиторий не попадает;
   - README и SPLIT из `docs/split` — в корень (`README.md`, `docs/SPLIT.md`);
   - перед фильтром в копию `ext-mv` добавлен коммит разбивки (этапы 1–2), чтобы `git log --follow` вёл новые пути к старым `packages/gmv/...`: 218 файлов распознаны как переименования;
   - коммит «ui fix» отфильтрован (только расширение); осталось 12 коммитов истории + разбивка + корневые файлы репозитория.
4. ✅ **`ext-mv` берёт библиотеку из соседней папки `../gmv`** (сделано 09.11.2026):
   - из `ext-mv` удалены `packages/`, `tools/`, `scripts/` (библиотечные), `tsconfig.check.json`, `docs/split`;
   - `workspaces` в `ext-mv`: `apps/*` и `../gmv/packages/*` — `npm install` связывает `node_modules/@gmvjs/*` с пакетами `gmv`;
   - сборка расширения, typecheck и тесты берут пакеты из исходников (`gmv-source`) и разрешают их через `node_modules` самого `ext-mv` (`preserveSymlinks` в TypeScript и Vite, `server.deps.inline` в Vitest) — `npm install` в `gmv` для расширения не нужен;
   - `assimpjs` — явная зависимость `apps/extension` (расширение копирует его файлы в сборку);
   - проверено на раскладке `<папка>/gmv` + `<папка>/ext-mv`: typecheck, 10 тестов расширения, сборка, Firefox lint 0/0, e2e 14.
5. ✅ **Перестройка по движкам** (09.11.2026) — см. §9.
6. **Опубликовать `0.1.0`**, перевести `ext-mv` на версии из npm.

Шаги 1–2 обратимы и проверяются существующими тестами. Шаг 3 — только перенос файлов.

## 7. После разбивки: что остаётся в `ext-mv`

- `apps/extension` — расширение (Chrome / Firefox), импортирует `@gmvjs/core`, `@gmvjs/renderer`, `@gmvjs/all`, `@gmvjs/assimp`. Сейчас оно берёт из ядра `autoLayers` и `XRAY_FX_PART` — после шага 1 они придут из `@gmvjs/xray-v1`.
- `tools/` — уходят в репозиторий `gmv` (проверки и конвертеры библиотеки): `smoke`, `peek`, `render-ppm`, `export-xray`, `xray-roundtrip`, `metro-subset`.
- `docs/` — история проверок по играм (ROADMAP) остаётся у расширения. Описание форматов переезжает в README пакетов движков.

## 8. Открытые вопросы

1. ✅ **Scope в npm.** Задумывался `@gmv`, но организация `gmv` уже занята другим владельцем (пустая, 09.11.2026: публикация давала 404). Пакеты публикуются в `@gmvjs` (организация `gmvjs`, владелец — shibisty).
2. **Лицензия** — нужна до первой публикации.
3. **Имена подпутей.** Предложены короткие имена (`cop`, `nfsw`, `2033`, `cryengine3`), а `id` пресетов остаются прежними (`stalker-cop`, `nfsworld`, `metro2033`, `cryengine`): сохранённые настройки расширения не ломаются.
4. **Мета-пакет:** `@gmvjs/all` или пакет без scope `gmv` (сейчас так называется пакет в `ext-mv`).

## 9. Перестройка по движкам

Сделано 09.11.2026, до первой публикации. Верхний уровень — только движок, затем (если есть) версия, затем игра. Издателей и серий в именах нет. Мосты через экспорт — внутри пакета своего движка.

**Номер версии в имени** (уточнено тем же днём, в том числе ради поиска в npm): слитно, если номер — часть имени движка (`unreal2`, `idtech3`, `cryengine1`, `source1`, `source2`, `creation1`, `dunia1`, `hpl2`, `real-virtuality4`, `eagl4`); через `-v`, если это версия продукта (`xray-v1` — X-Ray 1.0/1.5/1.6, `renderware-v3` — RenderWare 3.x); без номера — у движков без публичных номеров (`4a`, `vostok`, `rage`, `enfusion`, `goldsrc`, `spintires`, `lithtech`, `gamebryo`, `iw`). Пакеты, покрывавшие несколько версий, разделены. NFS III / High Stakes вышли до EAGL — пакет назван по формату, `fce`.

| Было | Стало | Подпути |
|---|---|---|
| `@gmvjs/xray` | `@gmvjs/xray-v1` | `soc`, `cs`, `cop`, `sdk` |
| `@gmvjs/metro` | `@gmvjs/4a` | `metro2033` (был `2033`) |
| `@gmvjs/gamebryo` | `@gmvjs/gamebryo` | `fo3`, `fnv` |
| | `@gmvjs/creation1` | `skyrim`, `skyrimse` |
| `@gmvjs/renderware` | `@gmvjs/renderware-v3` | `gta3`, `gtavc`, `gtasa` |
| `@gmvjs/valve` | `@gmvjs/goldsrc` | `hl1` |
| | `@gmvjs/source1` | `hl2`, `vtmb` |
| | `@gmvjs/source2` | `gltf` (мост glTF, peer `@gmvjs/assimp`) |
| `@gmvjs/idtech` | `@gmvjs/idtech2` | `quake`, `quake2` (+ `frames`) |
| | `@gmvjs/idtech3` | `quake3` |
| | `@gmvjs/idtech4` | `doom3`, `quake4` |
| `@gmvjs/unreal` | `@gmvjs/unreal2` | `lineage2`, `ue2` (новый мост PSK) (+ `psk`) |
| | `@gmvjs/unreal1`, `unreal3`, `unreal4`, `unreal5` | `ue1`, `ue3`, `ue4`, `ue5` (мосты PSK; были пресеты `ue123`, `ue45`) |
| `@gmvjs/cryengine` | `@gmvjs/cryengine1` | `farcry` |
| | `@gmvjs/cryengine3` | `cgf` (был `cryengine3`), `dae` |
| `@gmvjs/hpl` | `@gmvjs/hpl1` | `penumbra` |
| | `@gmvjs/hpl2` | `amnesia`, `amfp` |
| `@gmvjs/arma` | `@gmvjs/real-virtuality3` | `arma2` (+ `load`, `pbo`, `paa`) |
| | `@gmvjs/real-virtuality4` | `arma3` |
| `@gmvjs/dunia` | `@gmvjs/dunia1` | `farcry2` |
| `@gmvjs/ea` | `@gmvjs/fce` | `nfs3` |
| | `@gmvjs/eagl4` | `nfsw` |
| `@gmvjs/beamng` | `@gmvjs/torque3d` | `beamng` (был `drive`) |
| `@gmvjs/cast` | `@gmvjs/iw` | `cod` |

Без изменений: `vostok`, `rage`, `enfusion`, `lithtech`, `spintires` и служебные пакеты. Всего публикуемых пакетов — 38.

- **Зависимости версий.** Разные движки друг от друга не зависят; новая версия берёт код старой по подпутям: `creation1` → `gamebryo` (`load`, `bsa`), `idtech3` → `idtech2/frames`, `cryengine3` → `cryengine1` (`resolveCryMtl`), `real-virtuality4` → `real-virtuality3` (`load`, `pbo`, `paa`), `unreal1/3/4/5` → `unreal2` (`pskFormat`, `psk`).
- **`id`.** `id` движка = имя пакета. Префикс `id` формата — семейство (`source-mdl`, `creation-nif`, `idtech-md3`, `4a-level`, `torque3d-pc`), номер — только если формат есть в нескольких пакетах-версиях: `rv3-p3d`/`rv4-p3d`, `rv3-class`/`rv4-class`, `cry1-cgf`/`cry3-cgf`, `hpl1-dae`/`hpl2-dae`, `unreal1-psk`…`unreal5-psk`; архивы и кодеки второй версии — `creation-bsa`, `rv4-pbo`, `rv4-paa`. **`id` пресетов не менялись**, кроме мостов Unreal: `ue123` → `ue1`, `ue3`; `ue45` → `ue4`, `ue5`; новый `ue2`. Сохранённый в расширении пресет `ue123`/`ue45` сбросится на выбор по умолчанию.
- **Автоопределение.** `.mdl` `IDST`: v10 → `goldsrc-mdl`, v44–49 и 2531 → `source-mdl`. `.nif`: bsver ≥ 83 → `creation-nif`. `.bsa`: v105 → `creation-bsa`. `.p3d`: ODOL ≥ 68 → `rv4-p3d`, иначе `rv3-p3d`. `.cgf`: CryTek → `cry1-cgf`, CrCh/#ivo → `cry3-cgf`. Старшая версия без младшей тоже читает «чужие» файлы (оценка 0.5). `.psk` одинаков у всех Unreal — решает пресет: `Registry.detect` теперь сортирует кандидатов по оценке без потолка 1, иначе бонус пресета терялся.
- **Условие сборки из исходников** переименовано `@gmvjs/source` → `gmv-source` (не путать с пакетом движка). В `ext-mv` обновлены `vite.config.ts`, `tsconfig.base.json`, `apps/extension/vite.config.ts`, `docs/ARCHITECTURE.md`; расширение импортирует `@gmvjs/xray-v1`.
- `cryengine3/dae` — пресет движка `cryengine3`, `source2/gltf` — движка `source2` (раньше у обоих был `assimp`).
