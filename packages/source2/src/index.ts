// Source 2 (Valve): compiled resources — models (vmdl_c), maps (vmap_c / vwrld_c from maps/<map>.vpk), textures (vtex_c),
// materials (vmat_c); Counter-Strike 2 first. Archives are VPK v2 (@gmvjs/source1). Also a bridge for glTF exported by Source 2 Viewer.
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import type { TextureLibrary, TextureSource } from '@gmvjs/core/textures';
import type { Mesh } from '@gmvjs/core/types';
import { EN } from './i18n';

/** Header of a compiled Source 2 resource: u32 size, u16 header version 12, u16 version, u32 block offset 8. */
const isResource = (h: Uint8Array) => h.length >= 16 && h[4] === 12 && h[5] === 0 && h[8] === 8 && h[9] === 0 && h[10] === 0 && h[11] === 0;
const stripC = (p: string) => p.toLowerCase().replace(/\\/g, '/');

/** Color texture of a mesh: the vtex_c path found at load, or read from its vmat_c. */
async function resolveVtex(mesh: Mesh, lib: TextureLibrary): Promise<TextureSource | null> {
  const paths = [...(mesh.materialPaths ?? []), ...(mesh.material ? [mesh.material] : [])].map(stripC);
  for (const p of paths) {
    if (p.endsWith('.vtex_c')) { const e = lib.findEntry(p); if (e) return e[0].fileOf(e[1]); }
  }
  for (const p of paths) {
    if (!p.endsWith('.vmat_c')) continue;
    const e = lib.findEntry(p);
    if (!e) continue;
    const { readResource, kvArr, kvObj, kvStr } = await import('./resource');
    const d = kvObj(readResource(await e[0].read(e[1])).kv('DATA'));
    for (const t of kvArr(d?.m_textureParams)) {
      const o = kvObj(t), name = kvStr(o?.m_name);
      if (!/^g_t(Color|Color1|Layer1Color|ColorA)$/.test(name)) continue;
      const te = lib.findEntry(stripC(kvStr(o?.m_pValue)) + '_c');
      if (te) return te[0].fileOf(te[1]);
    }
  }
  return null;
}

export const source2Engine: EnginePlugin = defineEngine({
  id: 'source2',
  title: 'Source 2 (Valve)',
  i18n: { en: EN },
  formats: [
    {
      id: 'source2-vmdl', title: 'Source 2 vmdl_c', engine: 'source2', extensions: ['vmdl_c'], status: 'beta', motionExtensions: ['vnmclip_c'],
      sniff: (h) => (isResource(h) ? 0.9 : 0),
      load: async (main, ctx) => (await import('./map')).loadVmdl(main, ctx),
      resolveTexture: (mesh, _model, lib) => resolveVtex(mesh, lib),
    },
    {
      id: 'source2-vmap', title: 'Source 2 vmap_c / vwrld_c (карты)', engine: 'source2', extensions: ['vmap_c', 'vwrld_c'], status: 'beta',
      sniff: (h) => (isResource(h) ? 0.9 : 0),
      load: async (main, ctx) => (await import('./map')).loadVmap(main, ctx),
      resolveTexture: (mesh, _model, lib) => resolveVtex(mesh, lib),
    },
  ],
  codecs: [{ id: 'vtex_c', extensions: ['vtex_c'], decode: async (b) => (await import('./texture')).decodeVtex(b) }],
  games: [
    { id: 'cs2', group: 'Игры', title: 'Counter-Strike 2 (Source 2)', engine: 'source2', formats: ['source2-vmdl', 'source2-vmap'], status: 'beta', markers: ['game/csgo/pak01_dir.vpk', 'csgo/pak01_dir.vpk'],
      ui: { archives: true, archiveExts: ['vpk'], archiveLabel: 'Открыть pak01_dir.vpk (+ части) и maps/<карта>.vpk…', zUp: true },
      hint: 'Модели vmdl_c (сетки meshopt, LOD 0) и карты: откройте maps/<карта>.vpk и выберите <карта>.vmap_c — мировая геометрия, агрегаты и модели сущностей. Материалы vmat_c и текстуры vtex_c (DXT, BC4/5/7) берутся из pak01_dir.vpk — откройте «Папку игры…» (game/csgo). Освещение: запечённая карта (BC6H) и солнце с тенями; небо — куб (скрыт по умолчанию). Персонажи и оружие со скелетом; анимации — клипы vnmclip_c из графов модели (читаются при выборе).' },
    { id: 'source2', group: 'Игры', title: 'Source 2: Dota 2, Half-Life: Alyx — через экспорт glTF', engine: 'source2', formats: ['assimp'], extensions: ['glb', 'gltf'], ui: { zUp: true }, status: 'bridge',
      hint: 'Для игр кроме CS2 экспортируйте модели в glTF/GLB в Source 2 Viewer (ValveResourceFormat) и откройте здесь. Файлы vmdl_c можно попробовать открыть и напрямую (пресет CS2).' },
  ],
});
