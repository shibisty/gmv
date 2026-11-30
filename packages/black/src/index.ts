// Black (Criterion Games, PlayStation 2, 2006): levels straight from the DVD image. A level is a set of streaming units
// (levels/level_NN/unit_NN.bin): textures uploaded to the GS (swizzled PSMT4/PSMT8 with CLUTs), world chunks and props
// as VIF packets for VU1 (triangle strips, 16-bit or float positions), lightmaps and prop placements.
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

export const blackEngine: EnginePlugin = defineEngine({
  id: 'black',
  title: 'Black (PS2)',
  i18n: { en: EN },
  formats: [
    {
      id: 'black-level', title: 'Black (PS2): уровень — раздел unit_NN.bin или весь уровень (level.awd: все разделы папки)', engine: 'black', extensions: ['bin', 'awd'], status: 'beta',
      sniff: (h, name) => {
        const n = name.replace(/^.*[\\/]/, '').toLowerCase();
        if (n === 'level.awd') return 1;
        return /^unit_\d+\.bin$/.test(n) && h[0] === 0x18 && h[1] === 0 && h[2] === 0 && h[3] === 0 ? 1 : 0;
      },
      load: async (main) => (await import('./level')).loadBlackLevel(main),
    },
  ],
  games: [
    { id: 'black', group: 'Игры', title: 'Black (PlayStation 2, 2006) — уровни прямо из образа DVD', engine: 'black', formats: ['black-level'], status: 'beta', markers: ['SLUS_213.76', 'LEVELS'],
      ui: { archives: true, archiveExts: ['iso'], archiveLabel: 'Открыть образ диска (.iso)…' },
      hint: 'Откройте образ DVD (.iso) через «Открыть образ…»: файловая система ISO 9660 читается прямо из образа. Уровень целиком — LEVELS/LEVEL_NN/LEVEL.AWD (собираются все разделы UNIT_*.BIN этой папки), отдельный раздел — UNIT_NN.BIN. Мир — участки с картами освещения (сведены в один атлас), объекты расставлены по своим местам с запечённым освещением вершин; показывается ближний уровень детализации. Текстуры PS2 читаются через эмуляцию памяти GS (расплетание PSMT4/PSMT8, палитры CLUT).' },
  ],
});
