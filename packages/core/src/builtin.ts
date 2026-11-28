// The core's built-in "engine": shared archives (ZIP) and codecs (DDS, TGA, PCX) used by many games.
import { hasMagic } from './binary';
import { openZip } from './archives/zip';
import { decodeDDS } from './images/dds';
import { decodePCX } from './images/pcx';
import { decodeTGA } from './images/tga';
import { defineEngine, type EnginePlugin } from './plugin';
import { EN } from './builtin-en';

export const coreEngine: EnginePlugin = defineEngine({
  id: 'core',
  title: 'Общие форматы',
  i18n: { en: EN },
  archives: [
    {
      id: 'zip',
      title: 'ZIP (pk3, pk4, iwd, CryEngine .pak)',
      engine: 'core',
      extensions: ['zip', 'pk3', 'pk4', 'iwd', 'pak'],
      sniff: (h) => (hasMagic(h, 'PK\x03\x04') || hasMagic(h, 'PK\x05\x06') ? 1 : 0),
      // CryEngine .pak (Far Cry, Crysis, KCD) and id Tech pk3 / pk4 open by themselves in the "Game folder": only the ZIP central directory is read
      openFromFolder: (_h, name) => /\.(pak|pk3|pk4)$/i.test(name),
      open: (file) => openZip(file),
    },
  ],
  exporters: [
    {
      id: 'obj',
      title: 'OBJ + MTL (Blender, 3ds Max, любой 3D-редактор)',
      target: 'obj',
      description: 'Геометрия в bind-позе, UV, нормали и материалы с текстурами DDS — одним ZIP. Кости и анимации OBJ не хранит.',
      fields: [
        { id: 'name', label: 'Имя файла', type: 'text', default: (_m, base) => base },
        { id: 'scale', label: 'Масштаб', type: 'number', min: 0, step: 0.01, default: 1 },
      ],
      run: async (model, values, ctx) => (await import('./writers/obj')).exportObj(model, values, ctx),
    },
  ],
  codecs: [
    { id: 'dds', extensions: ['dds'], decode: (b) => decodeDDS(b) },
    { id: 'tga', extensions: ['tga'], decode: (b) => decodeTGA(b) },
    { id: 'pcx', extensions: ['pcx'], decode: (b) => decodePCX(b) },
  ],
});
