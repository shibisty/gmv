// Wolfenstein 3D engine (id Software, 1992): Wolfenstein 3D and Spear of Destiny. Levels from GAMEMAPS (+ MAPHEAD)
// in 3D with the walls, doors and sprites of VSWAP; the palette is read from the game's executable.
import { defineEngine, type EnginePlugin, type LoadContext } from '@gmvjs/core/plugin';
import type { Model, VFile } from '@gmvjs/core/types';
import { EN } from './i18n';

const EXTS = ['wl6', 'wl1', 'wl3', 'sod', 'sdm', 'sd1', 'sd2', 'sd3'];
const nameOf = (n: string) => n.replace(/^.*[\\/]/, '');

async function paletteFor(ctx: LoadContext, sod: boolean): Promise<Uint8Array | null> {
  const { exePalette } = await import('./exe');
  for (const n of sod ? ['SPEAR.EXE', 'Spear.exe', 'spear.exe'] : ['WOLF3D.EXE', 'wolf3d.exe', 'Wolf3d.exe']) {
    const b = await ctx.sibling(n);
    if (b) { const p = exePalette(new Uint8Array(b)); if (p) return p; }
  }
  return null;
}

async function loadMap(main: VFile, ctx: LoadContext): Promise<Model> {
  const [{ unpackMap }, { readVswap }, { buildLevel }] = await Promise.all([import('./archive'), import('./data'), import('./level')]);
  const { map, game, pal } = unpackMap(new Uint8Array(await main.arrayBuffer()));
  let vs: Uint8Array | null = null;
  for (const e of game === 'sod' ? ['sod', 'sdm', 'sd1', 'sd2', 'sd3'] : ['wl6', 'wl1', 'wl3']) {
    vs = (await ctx.readPath(`vswap.${e}`)) ?? (await ctx.sibling(`VSWAP.${e.toUpperCase()}`).then((b) => (b ? new Uint8Array(b) : null)));
    if (vs) break;
  }
  if (!vs) throw new Error(`${main.name}: не найден VSWAP — откройте GAMEMAPS вместе с папкой игры`);
  return buildLevel(map, readVswap(vs), pal, game);
}

export const wolf3dEngine: EnginePlugin = defineEngine({
  id: 'wolf3d',
  title: 'Wolfenstein 3D engine',
  i18n: { en: EN },
  formats: [
    {
      id: 'wolf3d-map', title: 'Wolfenstein 3D / Spear of Destiny: уровень (из GAMEMAPS)', engine: 'wolf3d', extensions: ['w3dmap'], status: 'beta',
      sniff: (h) => (h[0] === 0x57 && h[1] === 0x33 && h[2] === 0x44 && h[3] === 0x4d ? 1 : 0),
      load: loadMap,
    },
    {
      id: 'wolf3d-vswap', title: 'Wolfenstein 3D / Spear of Destiny: VSWAP — стены и спрайты', engine: 'wolf3d', extensions: EXTS, status: 'beta',
      sniff: (_h, name) => (/^vswap\./i.test(nameOf(name)) ? 1 : 0),
      async load(main, ctx) {
        const [{ readVswap }, { vswapSheet }] = await Promise.all([import('./data'), import('./sheet')]);
        return vswapSheet(readVswap(new Uint8Array(await main.arrayBuffer())), await paletteFor(ctx, /\.s[od]/i.test(main.name)), main.name);
      },
    },
  ],
  archives: [
    {
      id: 'wolf3d-gamemaps', title: 'Wolfenstein 3D GAMEMAPS', engine: 'wolf3d', extensions: EXTS,
      companionNames: /^(maphead|vswap|vgahead|vgadict|vgagraph|audiohed|audiot|config)\.(wl[1-6]|sod|sd[1-3m])$|^(wolf3d|spear)\.exe$/i,
      sniff: (_h, name) => (/^gamemaps\./i.test(nameOf(name)) ? 1 : 0),
      openFromFolder: (_h, name) => /^gamemaps\./i.test(nameOf(name)),
      open: async (file, siblings) => (await import('./archive')).openGameMaps(file, siblings),
    },
  ],
  games: [
    { id: 'wolf3d', group: 'Игры', title: 'Wolfenstein 3D — уровни в 3D (GAMEMAPS, VSWAP)', engine: 'wolf3d', formats: ['wolf3d-map', 'wolf3d-vswap'], status: 'beta', markers: ['base/GAMEMAPS.WL6', 'GAMEMAPS.WL6'],
      ui: { archives: true, archiveExts: ['wl6', 'wl1'], archiveLabel: 'Открыть GAMEMAPS.WL6…' },
      hint: 'Выберите «Папку игры» (base) — GAMEMAPS.WL6 откроется сам: уровни maps/NN <имя>.w3dmap со стенами, дверьми, предметами и противниками всех уровней сложности. Палитра берётся из WOLF3D.EXE (он сжат LZEXE и распаковывается на лету). VSWAP.WL6 открывается и сам по себе — все стены и спрайты листом.' },
    { id: 'sod', group: 'Игры', title: 'Spear of Destiny — уровни в 3D (GAMEMAPS, VSWAP)', engine: 'wolf3d', formats: ['wolf3d-map', 'wolf3d-vswap'], status: 'beta', markers: ['base/m1/GAMEMAPS.SOD', 'GAMEMAPS.SOD'],
      ui: { archives: true, archiveExts: ['sod', 'sdm'], archiveLabel: 'Открыть GAMEMAPS.SOD…' },
      hint: 'Выберите «Папку игры» (в Steam — base/m1, миссии m2/m3 — так же) — GAMEMAPS.SOD откроется сам; палитра — из SPEAR.EXE.' },
  ],
});
