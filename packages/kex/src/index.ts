// KEX Engine (Nightdive Studios): the runtime of the remasters of id Software games — Doom 64 (2020), Quake (2021),
// Quake II (2023), DOOM + DOOM II (2024). Their game data keeps the formats of the original engines, so the levels and
// models are read by @gmvjs/idtech1 (Doom WAD, Doom 64) and @gmvjs/idtech2 (Quake BSP / MDL, Quake II BSP / MD2, the
// rerelease MD5); this package gathers them under the KEX name (subpaths per remaster, src/remasters: they are not engine slices of their own) and reads KEX's own archive:
// .kpf (a ZIP — interface graphics, shaders, localization, fonts).
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const kexEngine: EnginePlugin = defineEngine({
  id: 'kex',
  title: 'KEX Engine (Nightdive)',
  i18n: { en: EN },
  formats: [],
  archives: [
    {
      // not opened from the "Game folder" by itself: next to the game's PAK / WAD it would only shadow their files
      id: 'kex-kpf', title: 'KEX package (.kpf)', engine: 'kex', extensions: ['kpf'],
      sniff: (h) => (h[0] === 0x50 && h[1] === 0x4b && h[2] === 3 && h[3] === 4 ? 1 : 0),
      open: async (file) => (await import('@gmvjs/core/archives/zip')).openZip(file),
    },
  ],
});
