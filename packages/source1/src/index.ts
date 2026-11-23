// Source 1 (Valve) and Troika Source (VTMB): MDL, BSP maps, VPK archives, VTF textures, VMT materials. GoldSrc and Source 2 are the @gmvjs/goldsrc and @gmvjs/source2 packages.
import { baseName, hasMagic, normPath, u32le } from '@gmvjs/core/binary';
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { decodeVTF } from './vtf';
import { matStem, vmtInfo, vmtKey } from './vmt';
import type { EngineMaps } from '@gmvjs/core/plugin';
import type { Mesh } from '@gmvjs/core/types';
import type { TextureLibrary, TextureSource } from '@gmvjs/core/textures';
import { EN } from './i18n';

/** Texture file by path without extension: .vtf or .tth+.ttz (VTMB, joined into a VTF). */
function textureFile(stem: string, lib: TextureLibrary): TextureSource | null {
  const t = lib.findEntry(stem + '.vtf');
  if (t) return t[0].fileOf(t[1]);
  const h = lib.findEntry(stem + '.tth');
  if (!h) return null;
  const z = lib.findEntry(stem + '.ttz');
  return { name: baseName(stem) + '.vtf', path: stem + '.vtf', arrayBuffer: async () => (await import('./tth')).tthToVtf(await h[0].read(h[1]), z ? await z[0].read(z[1]) : null) };
}

/** Text of the resulting .vmt (patch -> include) from a list of paths; null if not found. */
async function vmtText(paths: readonly string[], lib: TextureLibrary): Promise<string | null> {
  for (let p of paths) {
    if (/\.vtf$/.test(p)) continue;
    for (let depth = 0; depth < 3; depth++) {
      const hit = lib.findEntry(p);
      if (!hit) break;
      const text = await lib.readText(hit), info = vmtInfo(text);
      if (info.include) { p = 'materials/' + matStem(info.include) + '.vmt'; continue; }
      return text;
    }
  }
  return null;
}

/** Texture from a list of .vmt paths: patch -> include, $basetexture -> .vtf or .tth+.ttz (VTMB). */
async function resolveVmt(paths: readonly string[], lib: TextureLibrary): Promise<TextureSource | null> {
  for (const p of paths) {
    if (/\.vtf$/.test(p)) { const t = textureFile(p.replace(/\.vtf$/, ''), lib); if (t) return t; continue; } // already a texture (a map material from the pakfile)
    const text = await vmtText([p], lib), base = text ? vmtInfo(text).base : '';
    if (!base) continue;
    const t = textureFile('materials/' + matStem(base), lib);
    if (t) return t;
  }
  return null;
}

/** Material normal map: $bumpmap (for water and Refract, $normalmap; water's $bumpmap is an animated du/dv). */
async function resolveVmtMaps(paths: readonly string[], lib: TextureLibrary): Promise<EngineMaps | null> {
  const text = await vmtText(paths, lib);
  if (!text) return null;
  const sh = vmtInfo(text).shader, nm = /^(water|refract)$/.test(sh) ? vmtKey(text, '$normalmap') : vmtKey(text, '$bumpmap');
  if (!nm || /_dudv$/i.test(nm)) return null;
  const src = textureFile('materials/' + matStem(nm), lib);
  if (!src) return null;
  const image = await lib.decode(src);
  return { normal: { image, packing: 'rgb', label: `N ${image.width}×${image.height}` } };
}

const vmtPaths = (mesh: Mesh): string[] => mesh.materialPaths?.length ? mesh.materialPaths : mesh.texture ? ['materials/' + mesh.texture + '.vmt'] : [];

export const source1Engine: EnginePlugin = defineEngine({
  id: 'source1',
  title: 'Source 1 (Valve, Troika)',
  i18n: { en: EN },
  formats: [
    {
      id: 'source-mdl', title: 'Source MDL (v44–49, VTMB v2531)', engine: 'source1', extensions: ['mdl'], status: 'beta',
      sniff: (h) => {
        if (!hasMagic(h, 'IDST')) return 0;
        const v = u32le(h, 4);
        return (v >= 44 && v <= 49) || v === 2531 ? 1 : v === 10 ? 0 : 0.5; // v10 — GoldSrc (@gmvjs/goldsrc)
      },
      load: async (main, ctx) => (await import('./mdl')).loadSourceMdl(main, ctx),
      resolveTexture: (mesh, _model, lib) => resolveVmt(mesh.materialPaths ?? [], lib),
      resolveMaps: (mesh, _model, lib) => resolveVmtMaps(mesh.materialPaths ?? [], lib),
    },
    {
      id: 'source-bsp', title: 'Source BSP (VTMB v17; v19–21 без проверки)', engine: 'source1', extensions: ['bsp'], status: 'beta',
      sniff: (h) => (hasMagic(h, 'VBSP') ? 1 : 0),
      load: async (main, ctx) => (await import('./bsp')).loadSourceBsp(main, ctx),
      resolveTexture: (mesh, _model, lib) => resolveVmt(vmtPaths(mesh), lib),
      resolveMaps: (mesh, _model, lib) => resolveVmtMaps(vmtPaths(mesh), lib),
    },
  ],
  archives: [
    {
      id: 'vpk', title: 'Valve VPK v1/v2', engine: 'source1', extensions: ['vpk'],
      sniff: (h, name) => (u32le(h, 0) === 0x55aa1234 ? 1 : /^pack\d{3}\.vpk$/i.test(name) ? 0 : 0.5),
      // "Game folder": *_dir.vpk and single VPKs (CS2 maps/<map>.vpk) have the signature, the numbered parts do not
      openFromFolder: (h) => u32le(h, 0) === 0x55aa1234,
      async open(file, siblings) {
        const { openVpk, vpkPart } = await import('./vpk');
        const me = vpkPart(file.name);
        if (me && me[1] !== 'dir') return null; // parts are attached via *_dir.vpk
        const parts = new Map<number, typeof file>();
        if (me) for (const x of siblings) { const q = vpkPart(x.name); if (q && q[0] === me[0] && q[1] !== 'dir') parts.set(parseInt(q[1], 10), x); }
        return openVpk(file, parts);
      },
    },
    {
      id: 'vpk-troika', title: 'VPK Troika (Vampire: The Masquerade – Bloodlines, packNNN.vpk)', engine: 'source1', extensions: ['vpk'],
      sniff: (h, name) => (u32le(h, 0) !== 0x55aa1234 && /^pack\d{3}\.vpk$/i.test(name) ? 1 : 0),
      openFromFolder: (h, name) => u32le(h, 0) !== 0x55aa1234 && /^pack\d{3}\.vpk$/i.test(name),
      async open(file) {
        if (file.size <= 9) return null; // empty pack100/pack102
        return (await import('./vpkTroika')).openTroikaVpk(file);
      },
    },
  ],
  codecs: [{ id: 'vtf', extensions: ['vtf'], decode: (b) => decodeVTF(b) }],
  games: [
    { id: 'source', group: 'Игры', title: 'Source: HL2, CS:S, TF2, GMod, L4D, Portal, CS:GO…', engine: 'source1', formats: ['source-mdl'], status: 'beta', markers: ['gameinfo.txt'],
      ui: { archives: true, archiveExts: ['vpk'], archiveLabel: 'Открыть *_dir.vpk (+ части)…', zUp: true },
      hint: 'MDL + VVD + VTX (v44–49). Откройте *_dir.vpk вместе с *_000.vpk… или «Папку игры…». Материалы VMT/VTF подбираются сами. У персонажей — скелет и анимации, свои и общие из include-моделей (models/character/shared/…, ~1 500 на персонажа, кадры читаются при выборе).' },
    { id: 'vtmb', group: 'Игры', title: 'Vampire: The Masquerade – Bloodlines (Troika Source)', engine: 'source1', formats: ['source-mdl', 'source-bsp'], status: 'beta', markers: ['vampire/pack001.vpk'],
      ui: { archives: true, archiveExts: ['vpk'], archiveLabel: 'Открыть packNNN.vpk…', zUp: true },
      hint: 'Модели MDL v2531 (+ .dx80.vtx) и карты BSP v17 (maps/*.bsp: браши, дисплейсменты, карта освещения, реквизит). Текстуры .tth/.ttz через VMT. Откройте «Папку игры…» — папку игры целиком: Vampire/pack*.vpk и Unofficial_Patch подключатся сами. У персонажей — скелет и анимации, свои и общие из include-моделей (models/character/shared/…, ~1 500 на персонажа, кадры читаются при выборе).' },
  ],
});
