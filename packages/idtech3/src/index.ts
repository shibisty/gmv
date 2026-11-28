// id Tech 3: Quake III Arena, Return to Castle Wolfenstein, Enemy Territory — IBSP 46/47 maps, MD3, MDC, shader scripts;
// pk3 archives (ZIP, from the core).
import { hasMagic, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin, type GamePreset } from '@gmvjs/core/plugin';
import { EN } from './i18n';

const arch = (ext: string): GamePreset['ui'] => ({ archives: true, archiveExts: [ext], archiveLabel: `Открыть .${ext}…`, zUp: true });

export const idtech3Engine: EnginePlugin = defineEngine({
  id: 'idtech3',
  normalY: 'gl',
  title: 'id Tech 3',
  i18n: { en: EN },
  formats: [
    {
      id: 'idtech-md3', title: 'Quake III MD3', engine: 'idtech3', extensions: ['md3'], status: 'beta',
      sniff: (h) => (hasMagic(h, 'IDP3') ? 1 : 0),
      load: async (main) => (await import('./md3')).loadMd3(await main.arrayBuffer()),
    },
    {
      id: 'idtech-mdc', title: 'RTCW / ET MDC', engine: 'idtech3', extensions: ['mdc'], status: 'beta',
      sniff: (h) => (hasMagic(h, 'IDPC') ? 1 : 0),
      load: async (main) => (await import('./mdc')).loadMdc(await main.arrayBuffer()),
    },
    {
      id: 'idtech3-bsp', title: 'id Tech 3 BSP (IBSP 46 / 47)', engine: 'idtech3', extensions: ['bsp'], status: 'beta',
      sniff: (h) => (hasMagic(h, 'IBSP') && h.length >= 8 && (u32le(h, 4) === 46 || u32le(h, 4) === 47) ? 1 : 0),
      load: async (main, ctx) => (await import('./q3bsp')).loadQ3Bsp(main, ctx),
    },
  ],
  materials: [
    {
      // shader scripts: shader name (MD3 / MDC surfaces, BSP faces) -> texture of its first stage
      id: 'idtech3-shader',
      async resolve(mesh, lib) {
        const name = (mesh.material || mesh.texture || '').toLowerCase().replace(/\\/g, '/').replace(/\.(tga|jpg|png)$/, '');
        if (!name) return null;
        const map = await lib.memo('idtech3:shaders', async () => {
          const { parseShaders } = await import('./shader');
          const m = new Map();
          for (const a of lib.archives)
            for (const e of a.entries)
              if (e.path.startsWith('scripts/') && e.path.endsWith('.shader')) { try { parseShaders(new TextDecoder('latin1').decode(await a.read(e)), m); } catch { /* skip */ } }
          return m;
        });
        const sh = map.get(name);
        return sh?.map ? lib.find(sh.map) : null;
      },
    },
  ],
  games: [
    { id: 'quake3', group: 'Игры', title: 'Quake III Arena — карты BSP, модели MD3', engine: 'idtech3', formats: ['idtech3-bsp', 'idtech-md3'], ui: arch('pk3'), status: 'beta', markers: ['baseq3/pak0.pk3'],
      hint: 'Выберите «Папку игры» — baseq3 (или missionpack): pk3 откроются сами. Карты maps/*.bsp с патчами, освещением и текстурами через шейдеры scripts/*.shader; предметы и оружие — MD3.' },
    { id: 'rtcw', group: 'Игры', title: 'Return to Castle Wolfenstein — карты BSP, MDC / MD3', engine: 'idtech3', formats: ['idtech3-bsp', 'idtech-mdc', 'idtech-md3'], ui: arch('pk3'), status: 'beta', markers: ['main/sp_pak1.pk3'],
      hint: 'Выберите «Папку игры» — Main: pk3 откроются сами. Карты IBSP 47 с освещением и шейдерами, модели MDC (сжатый MD3) и MD3. Скелетные MDS пока не поддерживаются.' },
    { id: 'et', group: 'Игры', title: 'Wolfenstein: Enemy Territory — карты BSP, MDC / MD3', engine: 'idtech3', formats: ['idtech3-bsp', 'idtech-mdc', 'idtech-md3'], ui: arch('pk3'), status: 'beta', markers: ['etmain/pak0.pk3'],
      hint: 'Выберите «Папку игры» — etmain: pk3 откроются сами. Карты IBSP 47, модели MDC и MD3. Скелетные MDM / MDX пока не поддерживаются.' },
  ],
});
