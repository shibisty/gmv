// Unreal Engine 5: native IoStore packages (S.T.A.L.K.E.R. 2: StaticMesh, Texture2D) and a bridge for ActorX PSK/PSKX/PSA
// exported by FModel (PSK parsing comes from @gmvjs/unreal2).
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { oodleDecompress } from '@gmvjs/codecs/oodle';
import { pskFormat, pskUi } from '@gmvjs/unreal2';
import { EN } from './i18n';

const S2_HINT = 'Откройте папку игры (или Stalker2/Content/Paks): контейнеры .utoc/.ucas подключатся сами. Модели — пакеты StaticMesh (*.uasset, например _Stalker_2/nature/rocks/…/SM_*.uasset) с текстурами материалов из всех контейнеров, текстуры (T_*.uasset) — плоским изображением, включая виртуальные. Схема классов игры встроена (из Stalker2-Win64-Shipping.exe).';

export const unreal5Engine: EnginePlugin = defineEngine({
  id: 'unreal5',
  title: 'Unreal Engine 5',
  i18n: { en: EN },
  decompressors: { oodle: oodleDecompress },
  formats: [
    pskFormat('unreal5'),
    {
      id: 'unreal5-uasset',
      title: 'Пакет UE5 (IoStore): StaticMesh, Texture2D, уровни (.umap)',
      engine: 'unreal5',
      extensions: ['uasset', 'umap'],
      status: 'beta',
      load: async (main, ctx) => { const m = await import('./load'); return m.loadUasset(main, ctx, stalker2Schema); },
      resolveMaps: async (mesh, model) => {
        const f = (await import('./load')).normalLoader(model, mesh);
        const image = f ? await f() : null;
        return image ? { normal: { image, label: 'UE5' } } : null;
      },
    },
  ],
  archives: [
    {
      id: 'unreal5-iostore',
      title: 'Unreal Engine 5: контейнеры IoStore .utoc + .ucas',
      engine: 'unreal5',
      extensions: ['utoc'],
      companionExtensions: ['ucas'],
      openFromFolder: true,
      sniff: (h) => (h.length >= 16 && String.fromCharCode(...h.subarray(0, 16)) === '-==--==--==--==-' ? 1 : 0),
      open: async (file, siblings) => (await import('./archive')).openIoStore(file, siblings),
    },
  ],
  games: [
    { id: 'stalker2', group: 'Игры', title: 'S.T.A.L.K.E.R. 2: Heart of Chornobyl (2024)', engine: 'unreal5', formats: ['unreal5-uasset'], status: 'beta',
      ui: { archives: true, archiveExts: ['utoc', 'ucas'], archiveLabel: 'Открыть .utoc + .ucas…', zUp: true },
      hint: S2_HINT, markers: ['Stalker2.exe', 'Stalker2/Content/Paks/global.utoc'] },
    { id: 'ue5', group: 'Игры', title: 'Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…) — экспорт PSK/PSA (FModel)', engine: 'unreal5', formats: ['unreal5-psk'], ui: pskUi, status: 'bridge',
      hint: 'FModel: экспорт в PSK/PSKX/PSA и текстур в PNG. glTF из FModel открывайте через «Форматы (assimp) → glTF». Нативно читается S.T.A.L.K.E.R. 2 (отдельный пресет).' },
  ],
});

/** Class schema of S.T.A.L.K.E.R. 2, taken from its executable (tools/ue-schema.ts); a separate chunk, loaded on demand. */
export const stalker2Schema = (): Promise<import('./schema').Schema> => import('./schemas/stalker2').then((m) => m.load());
