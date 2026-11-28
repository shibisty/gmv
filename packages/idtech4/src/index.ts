// id Tech 4: Doom 3 / Quake 4 (MD5 + .md5anim, .proc levels, .mtr materials), pk4 archives (ZIP, from the core).
import { ascii, decodeText } from '@gmvjs/core/binary';
import { loadSameDirMotions } from '@gmvjs/core/session';
import { TextureLibrary } from '@gmvjs/core/textures';
import { parseMtr } from './mtr';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const arch = (ext: string): GamePreset['ui'] => ({ archives: true, archiveExts: [ext], archiveLabel: `Открыть .${ext}…`, zUp: true });
const md5ui: GamePreset['ui'] = { ...arch('pk4'), motionLabel: '+ .md5anim' };

export const idtech4Engine: EnginePlugin = defineEngine({
  id: 'idtech4',
  normalY: 'gl',
  title: 'id Tech 4',
  i18n: { en: EN },
  formats: [
    {
      id: 'idtech-md5', title: 'Doom 3 MD5mesh', engine: 'idtech4', extensions: ['md5mesh'], motionExtensions: ['md5anim'], status: 'beta',
      sniff: (h) => (/MD5Version/.test(ascii(h, 0, Math.min(h.length, 64))) ? 1 : 0.2),
      load: async (main) => (await import('./md5')).loadMd5(decodeText(await main.arrayBuffer())),
      async afterLoad(ctx) { await loadSameDirMotions(ctx, 'md5anim'); },
    },
    {
      id: 'idtech4-proc', title: 'Doom 3 / Quake 4 level (.proc)', engine: 'idtech4', extensions: ['proc'], status: 'beta',
      sniff: (h) => (/^\s*(mapProcFile003|PROC)/.test(ascii(h, 0, Math.min(h.length, 32))) ? 1 : 0),
      load: async (main, ctx) => (await import('./proc')).loadProc(main, ctx),
    },
  ],
  materials: [
    {
      // .mtr materials (Doom 3 / Quake 4): shader name -> diffusemap; also works for .lwo/.ase via assimp
      id: 'idtech-mtr',
      async resolve(mesh, lib) {
        if (!mesh.texture) return null;
        const map = await lib.memo('idtech:mtr', async () => {
          const m = new Map<string, string>();
          for (const a of lib.archives)
            for (const e of a.entries)
              if (e.path.endsWith('.mtr')) { try { parseMtr(decodeText(await a.read(e)), m); } catch { /* skip */ } }
          return m;
        });
        if (!map.size) return null;
        for (const n of TextureLibrary.candidates(mesh.texture))
          for (const c of [map.get(n), n + '_d']) { if (!c) continue; const f = lib.find(c); if (f) return f; }
        return null;
      },
    },
  ],
  games: [
    { id: 'doom3', group: 'Игры', title: 'Doom 3 — уровни .proc, модели MD5 (id Tech 4)', engine: 'idtech4', formats: ['idtech4-proc', 'idtech-md5'], ui: md5ui, status: 'beta', markers: ['base/pak000.pk4'],
      hint: 'Выберите «Папку игры» — base (или d3xp): pk4 откроются сами. Уровни maps/**/*.proc с моделями сущностей из .map; модели MD5 с анимациями .md5anim из папки модели; текстуры — из материалов .mtr.' },
    { id: 'quake4', group: 'Игры', title: 'Quake 4 — уровни .proc, модели MD5 (id Tech 4)', engine: 'idtech4', formats: ['idtech4-proc', 'idtech-md5'], ui: md5ui, status: 'beta', markers: ['q4base/pak001.pk4'],
      hint: 'Выберите «Папку игры» — q4base: pk4 откроются сами. Уровни .proc (формат PROC 4) и модели MD5, как в Doom 3.' },
  ],
});
