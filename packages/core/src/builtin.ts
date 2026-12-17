// The core's built-in "engine": shared archives (ZIP) and codecs (DDS, TGA, PCX) used by many games.
import { hasMagic } from './binary';
import { openZip } from './archives/zip';
import { findXisoBase, openXiso } from './archives/xiso';
import { isRawCdImage, openCdImage } from './archives/cdimage';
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
      // a .zip of a whole game (a disc image and .cue inside, game archives): its contents open as a game folder
      container: (name) => /\.zip$/i.test(name),
      open: (file) => openZip(file),
    },
    {
      // the volume descriptor lies 64 KB (and more) into the image, beyond the sniffed head: by extension, checked on opening
      id: 'xiso',
      title: 'Образ диска (.iso): Xbox / Xbox 360 (XDVDFS) или CD (ISO 9660)',
      engine: 'core',
      extensions: ['iso'],
      sniff: (_h, name) => (/\.iso$/i.test(name) ? 0.5 : 0),
      container: true,
      // an .iso without the Xbox descriptor is read as an ISO 9660 CD image
      open: async (file) => ((await findXisoBase(file)) !== null ? openXiso(file) : openCdImage(file)),
    },
    {
      // raw 2352-byte sector images of a .cue (PlayStation discs) and plain .img
      id: 'cdimage',
      title: 'Образ CD (.bin / .img с .cue, ISO 9660; PlayStation)',
      engine: 'core',
      extensions: ['bin', 'img'],
      companionExtensions: ['cue'],
      sniff: (h) => (isRawCdImage(h) ? 1 : 0),
      container: true,
      open: (file) => openCdImage(file),
    },
    {
      // builds, repacks and disc images packed with 7-Zip; split archives .7z.001, .002… are joined from the selected files
      id: '7z',
      title: 'Архив 7z (LZMA, LZMA2, BCJ, BCJ2, Delta; тома .7z.001…)',
      engine: 'core',
      extensions: ['7z', '001'],
      companionExtensions: Array.from({ length: 98 }, (_, i) => String(i + 2).padStart(3, '0')),
      sniff: (h) => (hasMagic(h, '7z\xbc\xaf\x27\x1c') ? 1 : 0),
      container: true,
      open: async (file, siblings) => {
        const { joinVolumes, openSevenZip } = await import('./archives/sevenzip');
        return openSevenZip(joinVolumes(file, siblings));
      },
    },
    {
      // mods, saves and repacks packed with WinRAR; volumes .partN.rar or .rar + .r00, .r01… are taken from the selected files
      id: 'rar',
      title: 'Архив RAR (RAR 5 и RAR 4: LZ, PPMd, фильтры; непрерывные архивы, тома .partN.rar / .r00…)',
      engine: 'core',
      extensions: ['rar'],
      companionExtensions: Array.from({ length: 100 }, (_, i) => 'r' + String(i).padStart(2, '0')),
      sniff: (h) => (hasMagic(h, 'Rar!\x1a\x07') ? 1 : 0),
      container: true,
      open: async (file, siblings) => {
        const { openRar, rarVolumes } = await import('./archives/rar');
        return openRar(rarVolumes(file, siblings));
      },
    },
    {
      // a game installer made with Inno Setup (GOG, repacks, patches): the files it would install, with setup-1.bin… next to it
      id: 'inno',
      title: 'Установщик Inno Setup (setup.exe и setup-1.bin…; версии 1.3–7.2)',
      engine: 'core',
      extensions: ['exe'],
      companionNames: /-\d+[a-z]?\.bin$/i,
      sniff: (h) => (hasMagic(h, 'MZ') || hasMagic(h, 'Inno Setup') ? 0.5 : 0),
      container: true,
      nested: /(setup|install)[^/]*\.exe$/i,
      // an .exe that is not an Inno Setup installer gives nothing (null), not an error: game executables are selected as companions too
      open: async (file, siblings) => {
        const { openInnoSetup } = await import('./archives/inno');
        return openInnoSetup(file, siblings);
      },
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
