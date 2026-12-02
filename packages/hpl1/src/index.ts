// HPL Engine 1 (Penumbra): Collada levels with portal rooms and entity references, .ent entities, skinned characters with
// the entity's animation files, static models — all native (assimp only as a fallback for props parseCollada cannot read).
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { MotionOnlyError } from '@gmvjs/core/types';
import { EN } from './i18n';

const ui: GamePreset['ui'] = { zUp: true };
const game = (id: string, title: string, hint: string): GamePreset => ({ id, group: 'Игры', title, engine: 'hpl1', formats: ['hpl1-dae', 'hpl1-ent'], hint, ui, status: 'beta' });
const head = (h: Uint8Array) => { let s = ''; for (let i = 0; i < Math.min(h.length, 256); i++) s += String.fromCharCode(h[i]!); return s; };

export const hpl1Engine: EnginePlugin = defineEngine({
  id: 'hpl1',
  title: 'HPL Engine 1',
  i18n: { en: EN },
  formats: [
    {
      // levels (maps/*.dae: _room / _ref_ nodes) are assembled natively with their entities; other models go through assimp
      id: 'hpl1-dae', title: 'HPL1 Collada (.dae): models and levels', engine: 'hpl1', extensions: ['dae'], status: 'beta',
      load: async (main, ctx) => {
        const xml = new TextDecoder().decode(await main.arrayBuffer());
        const map = await import('./map');
        if (map.isHpl1Map(xml)) return map.loadHpl1Map(main, ctx, xml);
        if (/<COLLADA[^>]*\bversion="1\.[0-3]/.test(xml)) return map.loadHpl1Static(main, ctx, xml); // assimp fails on Collada 1.3
        const ch = await import('./character');
        if (ch.isSkinned(xml)) return ch.loadHpl1Character(main, ctx, xml);
        if (ch.isAnimationOnly(xml)) throw new MotionOnlyError(`${main.name}: в файле только анимация — откройте модель персонажа (…_base.dae или .ent) и добавьте её`);
        try { return await map.loadHpl1Static(main, ctx, xml); } catch { return (await import('@gmvjs/assimp')).loadWithAssimp(ctx.files, main); }
      },
    },
    {
      id: 'hpl1-ent', title: 'HPL1 entity (.ent)', engine: 'hpl1', extensions: ['ent'], status: 'beta',
      sniff: (h) => (/<ENTITY[\s>]/.test(head(h)) ? 1 : 0),
      load: async (main, ctx) => (await import('./map')).loadHpl1Ent(main, ctx),
    },
  ],
  games: [
    game('penumbra', 'Penumbra: Overture / Black Plague / Requiem (HPL1)', 'Уровни maps/*.dae собираются целиком: комнаты, сущности _ref_ из .ent, материалы .mat. Персонажи (…_base.dae или .ent) — со скелетом и анимациями из .ent. Выберите «Папку игры» (redist) — модели и текстуры найдутся сами.'),
  ],
});
