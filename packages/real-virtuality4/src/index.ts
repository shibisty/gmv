// Real Virtuality 4 (Arma 3): PBO, PAA/PAC, P3D ODOL v68+ and config.bin. Parsers come from @gmvjs/real-virtuality3 (shared with Arma 2).
import { hasMagic } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { ODOL_RV4, odolVersion } from '@gmvjs/real-virtuality3';
import { EN } from './i18n';

export const realVirtuality4Engine: EnginePlugin = defineEngine({
  id: 'real-virtuality4',
  title: 'Real Virtuality 4 (Arma 3)',
  i18n: { en: EN },
  archives: [
    {
      // the PBO format is shared with Arma 2: if @gmvjs/real-virtuality3 is attached too, either one opens it (same code)
      id: 'rv4-pbo', title: 'PBO (Arma 3)', engine: 'real-virtuality4', extensions: ['pbo'],
      sniff: (head) => (head[0] === 0 && head[1] === 0x73 && head[2] === 0x72 && head[3] === 0x65 && head[4] === 0x56 ? 1 : head[0] ? 0.3 : 0),
      open: async (file) => (await import('@gmvjs/real-virtuality3/pbo')).openPbo(file),
    },
  ],
  codecs: [{ id: 'rv4-paa', extensions: ['paa', 'pac'], decode: async (buf) => (await import('@gmvjs/real-virtuality3/paa')).decodePaa(buf) }],
  formats: [
    {
      id: 'rv4-p3d', title: 'Arma 3 P3D (ODOL v68+)', engine: 'real-virtuality4', extensions: ['p3d'], status: 'beta',
      sniff: (head) => { const v = odolVersion(head); return v ? (v >= ODOL_RV4 ? 1 : 0.5) : hasMagic(head, 'MLOD') ? 0.6 : 0; },
      load: async (main, ctx) => (await import('@gmvjs/real-virtuality3/load')).loadP3d(main, ctx),
    },
    {
      id: 'rv4-class', title: 'Arma 3: класс из config.bin (модель + камуфляж + снаряжение)', engine: 'real-virtuality4', extensions: ['armacfg'], status: 'beta',
      load: async (main, ctx) => (await import('@gmvjs/real-virtuality3/load')).loadClass(main, ctx),
    },
  ],
  games: [
    {
      id: 'arma3', group: 'Игры', title: 'Arma 3', engine: 'real-virtuality4', formats: ['rv4-p3d', 'rv4-class'], status: 'beta', ui: { archives: true, archiveExts: ['pbo'], archiveLabel: 'Открыть .pbo (можно все из addons)…' }, markers: ['arma3_x64.exe', 'arma3.exe'],
      hint: 'Откройте папку мода (@Mod/addons) через «Папку игры» или выберите .pbo. Модели .p3d — в архивах; в папке «config» каждого PBO — классы (оружие с обвесом, форма, бронежилеты, шлемы, солдаты с экипировкой) с текстурами из конфига.',
    },
  ],
});
