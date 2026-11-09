// Gamebryo (Bethesda): NIF 20.2.0.7 + BSA archives — Fallout 3 / New Vegas. Skyrim LE/SE is Creation Engine 1 (@gmvjs/creation1); NIF and BSA parsing is shared.
import { ascii, hasMagic, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { archives: true, archiveExts: ['bsa'], archiveLabel: 'Открыть .bsa…', zUp: true, motionLabel: '+ .kf' };

/** Bethesda version (bsver) from the NIF header: 0 = none or not a NIF. FO3/FNV = 34, Skyrim LE = 83, SSE = 100, FO4 = 130. */
export function nifBsver(h: Uint8Array): number {
  let e = 0;
  while (e < 64 && e < h.length && h[e] !== 10) e++;
  const p = e + 1; // u32 version, u8 byte order, u32 user version, u32 block count, u32 bsver
  if (p + 17 > h.length || u32le(h, p + 5) < 3) return 0;
  return u32le(h, p + 13);
}
/** BSA version (103 Oblivion, 104 FO3/FNV/Skyrim LE, 105 SSE); 0 = not a BSA. */
export const bsaVersion = (h: Uint8Array): number => (hasMagic(h, 'BSA\0') && h.length >= 8 ? u32le(h, 4) : 0);
export const isNif = (h: Uint8Array): boolean => /^(Gamebryo|NetImmerse)/.test(ascii(h, 0, Math.min(h.length, 20)));

const game = (id: string, title: string, hint: string, markers: string[]): GamePreset => ({ id, group: 'Игры', title, engine: 'gamebryo', formats: ['gamebryo-nif'], hint, ui, status: 'stable', markers });

export const gamebryoEngine: EnginePlugin = defineEngine({
  id: 'gamebryo',
  title: 'Gamebryo (Bethesda)',
  i18n: { en: EN },
  formats: [
    {
      id: 'gamebryo-nif',
      title: 'NetImmerse/Gamebryo NIF',
      engine: 'gamebryo',
      extensions: ['nif'],
      motionExtensions: ['kf'],
      status: 'stable',
      // Skyrim and newer NIFs (bsver ≥ 83) belong to creation-nif; without @gmvjs/creation1 they are read here too
      sniff: (h) => (!isNif(h) ? 0 : nifBsver(h) >= 83 ? 0.5 : 1),
      load: async (main, ctx) => (await import('./load')).loadNif(main, ctx),
    },
  ],
  archives: [
    {
      id: 'bsa',
      title: 'Bethesda BSA (v103–105)',
      engine: 'gamebryo',
      extensions: ['bsa'],
      sniff: (h) => { const v = bsaVersion(h); return v === 103 || v === 104 ? 1 : v ? 0.5 : 0; },
      open: async (file) => (await import('./bsa')).openBsa(file),
    },
  ],
  games: [
    game('fo3', 'Fallout 3', 'NIF 20.2.0.7. Откройте Meshes/Textures .bsa и выберите модель из списка (или загрузите .nif и текстуры файлами). Персонажи и существа — со скелетом (skeleton.nif) и анимациями .kf.', ['fallout3.esm']),
    game('fnv', 'Fallout: New Vegas', 'NIF 20.2.0.7. Архивы .bsa (zlib). Скининг по skeleton.nif, анимации .kf (characters/_male/locomotion/mtidle.kf и др.).', ['falloutnv.esm']),
  ],
});
