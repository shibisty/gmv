// Java ME (J2ME) mobile games: .jar / .jad identification (MIDlet attributes, APIs used), M3G (JSR-184) models with
// textures, skinning, animations and scenes; every M3G model of a jar shown side by side.
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { isM3G } from './m3g';
import { isMbac, isMtra } from './mascot';
import { EN } from './i18n';

export { readM3G, isM3G, M3G_ID, T as M3G_TYPE, type M3GFile } from './m3g';
export { m3gModel, decodeImage2D, localMatrix } from './scene';
export { parseManifest, identify, loadGame, gallery, type GameInfo } from './jar';
export { catalogJar, catalogHtml, groupGames, cleanName, type CatalogEntry, type CatalogGame } from './catalog';
export { readMbac, readMtra, readMascotBmp, mascotModel, actionMatrix, isMbac, isMtra, unscramble, mascotBytes, type Mbac, type MtraAction } from './mascot';

const head = (h: Uint8Array) => { let s = ''; for (let i = 0; i < Math.min(h.length, 512); i++) s += String.fromCharCode(h[i]!); return s; };

export const j2meEngine: EnginePlugin = defineEngine({
  id: 'j2me',
  title: 'Java ME (мобильные игры)',
  i18n: { en: EN },
  formats: [
    {
      id: 'j2me-m3g', title: 'M3G (JSR-184)', engine: 'j2me', extensions: ['m3g'], status: 'beta',
      sniff: (h, name) => (isM3G(h) ? 1 : /\.m3g$/i.test(name) ? 0.3 : 0),
      load: async (main, ctx) => {
        const [{ readM3G }, { m3gModel }, { externalImages }, { mascotBytes }] = await Promise.all([import('./m3g'), import('./scene'), import('./jar'), import('./mascot')]);
        const f = await readM3G(mascotBytes(new Uint8Array(await main.arrayBuffer())).data);
        const ext = await externalImages(f.objects, async (uri) => (await ctx.readPath(uri.replace(/^\//, ''))) ?? (await ctx.sibling(uri.split('/').pop()!).then((b) => (b ? new Uint8Array(b) : null))));
        const m = m3gModel(f, { label: main.name, external: ext });
        if ((await import('./jar')).looksZUp(m)) m.defaultZUp = true;
        return m;
      },
    },
    {
      id: 'j2me-mbac', title: 'Mascot Capsule V3 (.mbac)', engine: 'j2me', extensions: ['mbac'], motionExtensions: ['mtra'], status: 'beta',
      // scrambled Fishlabs files have no magic at the start: the extension decides
      sniff: (h, name) => (isMbac(h) ? 1 : /\.mbac$/i.test(name ?? '') ? 0.3 : 0),
      load: async (main, ctx) => {
        const m = await import('./mascot');
        const fig = m.readMbac(m.mascotBytes(new Uint8Array(await main.arrayBuffer())).data);
        const stem = main.name.replace(/\.[^.]*$/, '');
        const bmp = await ctx.sibling(stem + '.bmp');
        let tex = null;
        if (bmp) try { tex = { name: stem + '.bmp', image: m.readMascotBmp(m.mascotBytes(new Uint8Array(bmp)).data) }; } catch { /* not an 8-bit BMP */ }
        const mtra = await ctx.sibling(stem + '.mtra');
        const mt = mtra ? m.mascotBytes(new Uint8Array(mtra)).data : null;
        const actions = mt && isMtra(mt) ? [{ name: stem, actions: m.readMtra(mt) }] : [];
        const model = m.mascotModel(fig, { label: main.name, textures: Array.from({ length: fig.numTextures }, () => tex), actions });
        model.loadMotions = async (f) => [m.mascotModel(fig, { actions: [{ name: f.name.replace(/\.mtra$/i, ''), actions: m.readMtra(m.mascotBytes(new Uint8Array(await f.arrayBuffer())).data) }] }).motions].flat();
        return model;
      },
    },
    {
      id: 'j2me-sprite', title: 'Gameloft sprite (ASprite / .bsprite)', engine: 'j2me', extensions: ['bsprite', 'sprite', 'tex'], status: 'beta',
      // version 0x03DF at the start, or after a u16 length (Asphalt 3 res/*.tex)
      sniff: (h) => ((h[0] === 0xdf && h[1] === 0x03) || (h[2] === 0xdf && h[3] === 0x03) ? 0.8 : 0),
      load: async (main) => {
        const [{ findASprites, spriteItems }, { readASprite }, { sheetModel }] = await Promise.all([import('./twod'), import('./asprite'), import('./sheet')]);
        const sprites = findASprites(new Uint8Array(await main.arrayBuffer()));
        const items = sprites.flatMap((b, i) => spriteItems(readASprite(b), sprites.length > 1 ? `${main.name} #${i}` : main.name));
        if (!items.length) throw new Error(`${main.name}: в спрайте нет кадров с пикселями`);
        return sheetModel(items, [`Спрайт Gameloft: ${main.name}, анимаций ${items.filter((x) => x.frames.length > 1).length}`]);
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
      id: 'j2me', group: 'Игры', title: 'Java ME (J2ME) — мобильные игры: jar / jad, модели M3G и Mascot Capsule, 2D-графика', engine: 'j2me', formats: ['j2me-game', 'j2me-m3g', 'j2me-mbac', 'j2me-sprite'], status: 'beta',
      hint: 'Откройте .jar (или .jad рядом с ним): игра определится по атрибутам MIDlet, все модели M3G (JSR-184) из архива встанут в ряд — с текстурами, скелетом и анимациями. Отдельные .m3g и .mbac (Mascot Capsule V3, анимации .mtra, текстура .bmp с тем же именем) тоже открываются. Переставленные байты моделей Fishlabs восстанавливаются. У двухмерных игр (и по выбору «Показ: 2D-графика» у трёхмерных) показываются картинки и спрайты Gameloft с анимациями — выбранная анимация играет крупно.',
    } satisfies GamePreset,
  ],
});
