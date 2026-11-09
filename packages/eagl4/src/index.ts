// EAGL 4 (Electronic Arts, Black Box): Need for Speed World — cars (GEOMETRY.bin + TEXTURES.BIN) and the city (TRACKS/*.BUN).
import { u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { EN } from './i18n';

/** The city (L5RA.BUN) and numbered streaming sections (STREAML5RA_5407.BUN); files with a hash in the name are libraries. */
const TRACK_RE = /(^|\/)tracks\/(stream[a-z]\d[a-z]{2}_\d+|[a-z]\d[a-z]{2})\.bun$/i, TRACK_NAME_RE = /^(stream[a-z]\d[a-z]{2}_\d+|[a-z]\d[a-z]{2})\.bun$/i;

export const eagl4Engine: EnginePlugin = defineEngine({
  id: 'eagl4',
  title: 'EAGL 4 (EA, Black Box): Need for Speed World',
  i18n: { en: EN },
  formats: [
    {
      id: 'nfsw-car', title: 'NFS World: машина (CARS/<машина>/GEOMETRY.bin)', engine: 'eagl4', extensions: ['bin'], status: 'beta',
      pathPattern: /(^|\/)geometry\.bin$/,
      // chunk 0x80134000 (Black Box geometry) at the start of the file
      sniff: (h) => (u32le(h, 0) === 0x80134000 ? 1 : 0),
      load: async (main, ctx) => (await import('./nfsgeom')).loadNfsCar(main, ctx),
    },
    {
      id: 'nfsw-track', title: 'NFS World: трасса (TRACKS/L5RA.BUN — город целиком, STREAML5RA_<N>.BUN — секция)', engine: 'eagl4', extensions: ['bun'], status: 'beta',
      pathPattern: TRACK_RE,
      sniff: (_h, name) => (TRACK_NAME_RE.test(name) ? 1 : 0),
      load: async (main, ctx) => (await import('./nfstrack')).loadNfsTrack(main, ctx),
    },
  ],
  games: [
    { id: 'nfsworld', group: 'Игры', title: 'Need for Speed: World (Black Box) — машины и город', engine: 'eagl4', formats: ['nfsw-car', 'nfsw-track'], extensions: [], status: 'beta', markers: ['nfsw.exe', 'CARS'],
      ui: { zUp: true },
      hint: 'Откройте «Папку игры» (папку с nfsw.exe). Машины: CARS/<машина>/GEOMETRY.bin — текстуры из TEXTURES.BIN рядом, CARS/TEXTURES.BIN и GLOBAL; показан LOD A: кузов и стоковый обвес, колёса и тормозные диски расставлены по аркам кузова, остальные детали тюнинга — в списке мешей. Панель «Вид модели»: цвет окраски, винил (CARS/VINYLS, на бока или капот) и колёса с дисками из библиотек CARS/WHEELS*; номер — фон «мирового» номера; LOD B–E — в списке мешей. Город: TRACKS/L5RA.BUN — весь город (около минуты, бюджет 7 млн треугольников), TRACKS/STREAML5RA_<N>.BUN — одна секция; общие объекты и текстуры берутся из файлов STREAML5RA_0x*.BUN.' },
  ],
});
