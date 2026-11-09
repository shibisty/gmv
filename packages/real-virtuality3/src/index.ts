// Real Virtuality 3 (Arma 2 / Operation Arrowhead, DayZ Mod): PBO, PAA/PAC, binarized P3D (ODOL up to v67) and config.bin.
// Parsers are shared with Real Virtuality 4 (Arma 3, @gmvjs/real-virtuality4): it takes them via the load, pbo, paa subpaths.
import { hasMagic, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

/** ODOL (P3D) version: Arma 2 up to 67, Arma 3 68 and later; 0 = not ODOL. */
export const odolVersion = (h: Uint8Array): number => (hasMagic(h, 'ODOL') && h.length >= 8 ? u32le(h, 4) : 0);
/** Arma 3 and later. */
export const ODOL_RV4 = 68;

export const realVirtuality3Engine: EnginePlugin = defineEngine({
  id: 'real-virtuality3',
  title: 'Real Virtuality 3 (Arma 2)',
  i18n: { en: EN },
  archives: [
    {
      id: 'pbo', title: 'PBO (Arma, DayZ)', engine: 'real-virtuality3', extensions: ['pbo'],
      sniff: (head) => (head[0] === 0 && head[1] === 0x73 && head[2] === 0x72 && head[3] === 0x65 && head[4] === 0x56 ? 1 : head[0] ? 0.3 : 0),
      open: async (file) => (await import('./pbo')).openPbo(file),
    },
  ],
  codecs: [{ id: 'paa', extensions: ['paa', 'pac'], decode: async (buf) => (await import('./paa')).decodePaa(buf) }],
  formats: [
    {
      id: 'rv3-p3d', title: 'Arma 2 P3D (ODOL)', engine: 'real-virtuality3', extensions: ['p3d'], status: 'beta',
      sniff: (head) => { const v = odolVersion(head); return v ? (v < ODOL_RV4 ? 1 : 0.5) : hasMagic(head, 'MLOD') ? 0.6 : 0; },
      load: async (main, ctx) => (await import('./load')).loadP3d(main, ctx),
    },
    {
      id: 'rv3-class', title: 'Arma 2: класс из config.bin (модель + камуфляж + снаряжение)', engine: 'real-virtuality3', extensions: ['armacfg'], status: 'beta',
      load: async (main, ctx) => (await import('./load')).loadClass(main, ctx),
    },
  ],
  games: [
    {
      id: 'arma2', group: 'Игры', title: 'Arma 2 / Operation Arrowhead / DayZ Mod', engine: 'real-virtuality3', formats: ['rv3-p3d', 'rv3-class'], status: 'beta', ui: { archives: true, archiveExts: ['pbo'], archiveLabel: 'Открыть .pbo…' }, markers: ['arma2oa.exe', 'arma2.exe'],
      hint: 'PBO из папки AddOns; бинаризованные P3D.',
    },
  ],
});
