// HPL Engine 2 (Amnesia): binary .msh models (skeleton, .anm animations), .map levels, .ent entities, Collada via assimp, .mat.
import { baseName } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { matDiffuse } from './mat';
import { isMsh } from './msh';
import { EN } from './i18n';

export { parseMat, matDiffuse, type HplMat } from './mat';
export { GameFiles, findEntry, normPath, fileBase, setExt } from './files';
export { xmlAll, xmlFirst, at, vec, nums, attrsOf, type XEl } from './xml';
export { readMsh, readAnm, isMsh, MSH_MAGIC, type MshFile, type MshAnimation, type MshBone, type MshSubmesh } from './msh';

const ui: GamePreset['ui'] = { zUp: true, motionLabel: 'Анимация .anm…' };
const FORMATS = ['hpl2-msh', 'hpl2-map', 'hpl2-ent', 'hpl2-dae'];
const game = (id: string, title: string, hint: string): GamePreset => ({ id, group: 'Игры', title, engine: 'hpl2', formats: FORMATS, hint, ui, status: 'beta' });
const head = (h: Uint8Array) => { let s = ''; for (let i = 0; i < Math.min(h.length, 256); i++) s += String.fromCharCode(h[i]!); return s; };

export const hpl2Engine: EnginePlugin = defineEngine({
  id: 'hpl2',
  title: 'HPL Engine 2',
  i18n: { en: EN },
  formats: [
    {
      id: 'hpl2-msh', title: 'HPL2 mesh (.msh)', engine: 'hpl2', extensions: ['msh'], motionExtensions: ['anm'], status: 'beta',
      sniff: (h) => (isMsh(h) ? 1 : 0),
      load: async (main, ctx) => (await import('./model')).loadMsh(main, ctx),
    },
    {
      id: 'hpl2-map', title: 'HPL2 level (.map)', engine: 'hpl2', extensions: ['map'], status: 'beta',
      sniff: (h) => (/<Level[\s>]/.test(head(h)) ? 1 : 0),
      load: async (main, ctx) => (await import('./map')).loadMap(main, ctx),
    },
    {
      id: 'hpl2-ent', title: 'HPL2 entity (.ent)', engine: 'hpl2', extensions: ['ent'], motionExtensions: ['anm'], status: 'beta',
      sniff: (h) => (/<Entity[\s>]/.test(head(h)) ? 1 : 0),
      load: async (main, ctx) => (await import('./ent')).loadEnt(main, ctx),
    },
    {
      id: 'hpl2-dae', title: 'HPL2 Collada (.dae) + .mat', engine: 'hpl2', extensions: ['dae'], status: 'beta',
      load: async (main, ctx) => (await import('@gmvjs/assimp')).loadWithAssimp(ctx.files, main),
    },
  ],
  materials: [
    {
      // HPL2 .mat next to the model (looked up by material name in the "Game folder")
      id: 'hpl-mat',
      async resolve(mesh, lib) {
        if (!mesh.material) return null;
        const base = baseName(mesh.material).toLowerCase().replace(/\.[^.]+$/, '');
        const hit = lib.findByBase(base + '.mat');
        if (!hit) return null;
        const tex = matDiffuse(await lib.readText(hit));
        return tex ? lib.find(tex) : null;
      },
    },
  ],
  games: [
    game('amnesia', 'Amnesia: The Dark Descent (HPL2)', 'Модели .msh (скелет, анимации .anm из папки animations), уровни .map (maps/…), сущности .ent; .dae — через assimp. Откройте «Папку игры…» (папка Amnesia) — меши, материалы .mat и текстуры найдутся по путям.'),
    game('amfp', 'Amnesia: A Machine for Pigs (HPL2)', 'Как для TDD: .msh / .anm, уровни .map, .ent, .mat. «Папка игры…» — папка игры.'),
  ],
});
