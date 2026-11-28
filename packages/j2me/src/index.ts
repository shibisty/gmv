// Java ME (J2ME) mobile games: .jar / .jad identification (MIDlet attributes, APIs used), M3G (JSR-184) models with
// textures, skinning, animations and scenes; every M3G model of a jar shown side by side.
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { isM3G } from './m3g';
import { EN } from './i18n';

export { readM3G, isM3G, M3G_ID, T as M3G_TYPE, type M3GFile } from './m3g';
export { m3gModel, decodeImage2D, localMatrix } from './scene';
export { parseManifest, identify, loadGame, gallery, type GameInfo } from './jar';

const head = (h: Uint8Array) => { let s = ''; for (let i = 0; i < Math.min(h.length, 512); i++) s += String.fromCharCode(h[i]!); return s; };

export const j2meEngine: EnginePlugin = defineEngine({
  id: 'j2me',
  title: 'Java ME (мобильные игры)',
  i18n: { en: EN },
  formats: [
    {
      id: 'j2me-m3g', title: 'M3G (JSR-184)', engine: 'j2me', extensions: ['m3g'], status: 'beta',
      sniff: (h) => (isM3G(h) ? 1 : 0),
      load: async (main, ctx) => {
        const [{ readM3G }, { m3gModel }, { externalImages }] = await Promise.all([import('./m3g'), import('./scene'), import('./jar')]);
        const f = await readM3G(new Uint8Array(await main.arrayBuffer()));
        const ext = await externalImages(f.objects, async (uri) => (await ctx.readPath(uri.replace(/^\//, ''))) ?? (await ctx.sibling(uri.split('/').pop()!).then((b) => (b ? new Uint8Array(b) : null))));
        return m3gModel(f, { label: main.name, external: ext });
      },
    },
    {
      id: 'j2me-game', title: 'Java ME game (.jar / .jad)', engine: 'j2me', extensions: ['jar', 'jad'], status: 'beta',
      sniff: (h) => (h[0] === 0x50 && h[1] === 0x4b ? 1 : /MIDlet-(Name|Jar-URL|1)\s*:/.test(head(h)) ? 1 : 0),
      load: async (main, ctx) => (await import('./jar')).loadJarOrJad(main, ctx),
    },
  ],
  games: [
    {
      id: 'j2me', group: 'Игры', title: 'Java ME (J2ME) — мобильные игры: jar / jad, модели M3G', engine: 'j2me', formats: ['j2me-game', 'j2me-m3g'], status: 'beta',
      hint: 'Откройте .jar (или .jad рядом с ним): игра определится по атрибутам MIDlet, все модели M3G (JSR-184) из архива встанут в ряд — с текстурами, скелетом и анимациями. Отдельный .m3g тоже открывается. Модели Mascot Capsule (.mbac) пока не поддерживаются.',
    } satisfies GamePreset,
  ],
});
