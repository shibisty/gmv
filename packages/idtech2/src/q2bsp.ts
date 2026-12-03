// Quake II BSP maps: IBSP version 38 and the extended QBSP of the rerelease (32-bit faces and edges).
// Textures textures/<name>.wal (8-bit, palette from pics/colormap.pcx; a hi-res .png/.tga with the same name wins,
// the .wal size still sets the texture coordinates), RGB lightmap, surface flags (sky / nodraw / translucent /
// warp), brush entities and MD2 models of point entities.
import { boundsOf } from '@gmvjs/core/geometry';
import { decodeTGA } from '@gmvjs/core/images/tga';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { DecodedImage, Mesh, Model, VFile } from '@gmvjs/core/types';
import { angleMatrix, skyCube, buildFaces, entAngles, paletteImage, parseEntities, staticPart, vec3, type BspFace, type BspTex, type Ent } from './bspcommon';
import { loadMd2 } from './models';

export const SURF = { LIGHT: 1, SKY: 4, WARP: 8, TRANS33: 0x10, TRANS66: 0x20, NODRAW: 0x80, HINT: 0x100, SKIP: 0x200, ALPHATEST: 0x02000000 } as const;
const HIDDEN_CLASS = /^(trigger_|func_areaportal|func_clip)/;

/** Point entities → MD2 models. */
export function q2EntityModel(e: Ent): string | null {
  const cls = (e.get('classname') ?? '').toLowerCase();
  const mdl = e.get('model');
  if (mdl && /\.md2$/i.test(mdl)) return mdl.toLowerCase();
  const M: Record<string, string> = {
    monster_soldier_light: 'monsters/soldier', monster_soldier: 'monsters/soldier', monster_soldier_ss: 'monsters/soldier', monster_infantry: 'monsters/infantry',
    monster_gunner: 'monsters/gunner', monster_berserk: 'monsters/berserk', monster_gladiator: 'monsters/gladiatr', monster_tank: 'monsters/tank', monster_tank_commander: 'monsters/tank',
    monster_chick: 'monsters/bitch', monster_parasite: 'monsters/parasite', monster_flyer: 'monsters/flyer', monster_brain: 'monsters/brain', monster_floater: 'monsters/float',
    monster_hover: 'monsters/hover', monster_medic: 'monsters/medic', monster_mutant: 'monsters/mutant', monster_flipper: 'monsters/flipper', monster_supertank: 'monsters/boss1',
    monster_boss2: 'monsters/boss2', monster_jorg: 'monsters/boss3/jorg', monster_makron: 'monsters/boss3/rider', misc_insane: 'monsters/insane',
    weapon_shotgun: 'weapons/g_shotg', weapon_supershotgun: 'weapons/g_shotg2', weapon_machinegun: 'weapons/g_machn', weapon_chaingun: 'weapons/g_chain',
    weapon_grenadelauncher: 'weapons/g_launch', weapon_rocketlauncher: 'weapons/g_rocket', weapon_hyperblaster: 'weapons/g_hyperb', weapon_railgun: 'weapons/g_rail', weapon_bfg: 'weapons/g_bfg',
    ammo_grenades: 'items/ammo/grenades/medium', ammo_shells: 'items/ammo/shells/medium', ammo_bullets: 'items/ammo/bullets/medium', ammo_cells: 'items/ammo/cells/medium',
    ammo_rockets: 'items/ammo/rockets/medium', ammo_slugs: 'items/ammo/slugs/medium',
    item_health: 'items/healing/medium', item_health_small: 'items/healing/stimpack', item_health_large: 'items/healing/large', item_health_mega: 'items/mega_h',
    item_armor_body: 'items/armor/body', item_armor_combat: 'items/armor/combat', item_armor_jacket: 'items/armor/jacket', item_armor_shard: 'items/armor/shard',
    item_quad: 'items/quaddama', item_invulnerability: 'items/invulner', item_adrenaline: 'items/adrenal', item_bandolier: 'items/band', item_pack: 'items/pack',
    item_silencer: 'items/silencer', item_breather: 'items/breather', item_enviro: 'items/enviro', item_power_screen: 'items/armor/screen', item_power_shield: 'items/armor/shield',
    key_data_cd: 'items/keys/data_cd', key_power_cube: 'items/keys/power', key_pyramid: 'items/keys/pyramid', key_data_spinner: 'items/keys/spinner', key_pass: 'items/keys/pass',
    key_blue_key: 'items/keys/key', key_red_key: 'items/keys/red_key', key_commander_head: 'monsters/commandr/head', key_airstrike_target: 'items/keys/target',
    misc_explobox: 'objects/barrels', misc_banner: 'objects/banner', misc_deadsoldier: 'deadbods/dude', misc_strogg_ship: 'ships/strogg1', misc_viper: 'ships/viper',
    misc_bigviper: 'ships/bigviper', misc_satellite_dish: 'objects/satellite', misc_blackhole: 'objects/black', misc_eastertank: 'monsters/tank', misc_easterchick: 'monsters/bitch',
  };
  return M[cls] ? `models/${M[cls]}/tris.md2` : null;
}

interface WalTex extends BspTex { flagsUnion?: number }

async function loadImage(ctx: LoadContext, base: string): Promise<DecodedImage | null> {
  for (const ext of ['png', 'tga'] as const) {
    const b = await ctx.readPath(`${base}.${ext}`);
    if (!b) continue;
    try {
      const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
      if (ext === 'tga') return decodeTGA(ab);
      if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(new Blob([ab]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        return { bitmap, width: bitmap.width, height: bitmap.height };
      }
    } catch { /* next */ }
  }
  return null;
}

export async function loadQ2Bsp(main: VFile, ctx: LoadContext): Promise<Model> {
  const buf = await main.arrayBuffer(), dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (buf.byteLength < 160) throw new Error('Не Quake II BSP');
  const magic = dv.getUint32(0, true), ext = magic === 0x50534251; /* QBSP */
  if ((magic !== 0x50534249 && !ext) || dv.getInt32(4, true) !== 38) throw new Error(magic === 0x50534249 ? `IBSP версии ${dv.getInt32(4, true)} — это не Quake II (38)` : 'Не Quake II BSP (IBSP 38)');
  const I = (o: number) => dv.getInt32(o, true), F = (o: number) => dv.getFloat32(o, true);
  const lumps: Array<[number, number]> = [];
  for (let i = 0; i < 19; i++) { const o = I(8 + i * 8), l = I(12 + i * 8); lumps.push(o > 0 && l > 0 && o + l <= buf.byteLength ? [o, l] : [0, 0]); }
  const [enO, enL] = lumps[0]!, [pO] = lumps[1]!, [vO] = lumps[2]!, [tiO, tiL] = lumps[5]!, [fO, fL] = lumps[6]!, [lO, lL] = lumps[7]!;
  const [eO] = lumps[11]!, [seO] = lumps[12]!, [mO, mL] = lumps[13]!;
  let entText = '';
  for (let p = enO; p < enO + enL && u8[p]; p++) entText += String.fromCharCode(u8[p]!);
  const ents = parseEntities(entText);
  const info: string[] = [];

  // textures from texinfo names
  const colormap = await ctx.readPath('pics/colormap.pcx');
  const palette = colormap && colormap.length > 769 && colormap[colormap.length - 769] === 12 ? colormap.subarray(colormap.length - 768) : null;
  const nTexinfo = Math.floor(tiL / 76);
  const texIndex = new Map<string, number>(), texs: WalTex[] = [], texOfInfo: number[] = [];
  const lost = new Set<string>();
  let hires = 0;
  for (let i = 0; i < nTexinfo; i++) {
    const o = tiO + i * 76;
    let name = '';
    for (let k = 0; k < 32 && u8[o + 40 + k]; k++) name += String.fromCharCode(u8[o + 40 + k]!);
    name = name.toLowerCase().replace(/\\/g, '/');
    let ti = texIndex.get(name);
    if (ti === undefined) {
      ti = texs.length;
      texIndex.set(name, ti);
      const wal = await ctx.readPath(`textures/${name}.wal`);
      let w = 64, h = 64, image: DecodedImage | null = null;
      if (wal && wal.length >= 100) {
        const wd = new DataView(wal.buffer, wal.byteOffset, wal.byteLength);
        w = wd.getUint32(32, true); h = wd.getUint32(36, true);
        const o0 = wd.getUint32(40, true);
        if (o0 + w * h <= wal.length) image = paletteImage(wal.subarray(o0, o0 + w * h), w, h, palette, -1);
      }
      const hi = await loadImage(ctx, `textures/${name}`);
      if (hi) { image = hi; hires++; if (!wal) { w = hi.width; h = hi.height; } }
      if (!image) lost.add(name);
      texs.push({ name, width: w, height: h, image });
    }
    texOfInfo.push(ti);
  }

  const draws: Array<{ model: number; off: number[]; hidden: boolean }> = [{ model: 0, off: [0, 0, 0], hidden: false }];
  for (const e of ents) {
    const m = /^\*(\d+)$/.exec(e.get('model') ?? '');
    if (m) draws.push({ model: +m[1]!, off: vec3(e.get('origin')), hidden: HIDDEN_CLASS.test(e.get('classname') ?? '') });
  }
  const fSize = ext ? 28 : 20, nFaces = Math.floor(fL / fSize), nModels = Math.floor(mL / 48);
  const face = (i: number) => {
    const o = fO + i * fSize;
    return ext
      ? { plane: dv.getUint32(o, true), side: I(o + 4), firstEdge: I(o + 8), numEdges: I(o + 12), texinfo: I(o + 16), style0: u8[o + 20]!, lightofs: I(o + 24) }
      : { plane: dv.getUint16(o, true), side: dv.getUint16(o + 2, true), firstEdge: I(o + 4), numEdges: dv.getUint16(o + 8, true), texinfo: dv.getUint16(o + 10, true), style0: u8[o + 12]!, lightofs: I(o + 16) };
  };
  const edgeVert = (se: number) => { const e = I(seO + se * 4), a = Math.abs(e); return ext ? dv.getUint32(eO + a * 8 + (e < 0 ? 4 : 0), true) : dv.getUint16(eO + a * 4 + (e < 0 ? 2 : 0), true); };
  const faces: BspFace[] = [];
  const done = new Set<number>();
  let skipped = 0, skyFaces = 0;
  for (const d of draws) {
    if (d.model >= nModels) continue;
    const first = I(mO + d.model * 48 + 40), num = I(mO + d.model * 48 + 44);
    for (let fi = first; fi < first + num && fi < nFaces; fi++) {
      if (done.has(fi)) continue;
      done.add(fi);
      const f = face(fi);
      if (f.texinfo < 0 || f.texinfo >= nTexinfo || f.numEdges < 3) { skipped++; continue; }
      const ti = tiO + f.texinfo * 76, flags = I(ti + 32);
      if (flags & (SURF.NODRAW | SURF.HINT | SURF.SKIP)) { skipped++; continue; }
      const sky = !!(flags & SURF.SKY);
      if (sky) skyFaces++;
      const n = [F(pO + f.plane * 20), F(pO + f.plane * 20 + 4), F(pO + f.plane * 20 + 8)];
      if (f.side) for (let k = 0; k < 3; k++) n[k] = -n[k]!;
      const verts: number[][] = [];
      for (let k = 0; k < f.numEdges; k++) { const v = edgeVert(f.firstEdge + k); verts.push([F(vO + v * 12) + d.off[0]!, F(vO + v * 12 + 4) + d.off[1]!, F(vO + v * 12 + 8) + d.off[2]!]); }
      const sv = [F(ti), F(ti + 4), F(ti + 8), F(ti + 12)], tv = [F(ti + 16), F(ti + 20), F(ti + 24), F(ti + 28)];
      sv[3] = sv[3]! - (sv[0]! * d.off[0]! + sv[1]! * d.off[1]! + sv[2]! * d.off[2]!);
      tv[3] = tv[3]! - (tv[0]! * d.off[0]! + tv[1]! * d.off[1]! + tv[2]! * d.off[2]!);
      const alpha = flags & SURF.TRANS33 ? 0.33 : flags & SURF.TRANS66 ? 0.66 : 1;
      faces.push({
        verts, normal: n, tex: texOfInfo[f.texinfo]!, sv, tv,
        light: !(flags & (SURF.SKY | SURF.WARP)) && f.style0 !== 255 && f.lightofs >= 0 ? f.lightofs : -1,
        group: `${sky ? 'sky' : ''}|${alpha}|${d.hidden ? 1 : 0}|${flags & SURF.ALPHATEST ? 1 : 0}`, alpha,
        alphaTest: !!(flags & SURF.ALPHATEST), hidden: d.hidden || sky,
      });
    }
  }
  const built = buildFaces(faces, texs, lL ? u8.subarray(lO, lO + lL) : null, 3, 'карта');
  info.push(`Quake II ${ext ? 'QBSP' : 'IBSP'} 38: ${main.name} — граней ${faces.length.toLocaleString('ru')}, мешей ${built.meshes.length}, служебных пропущено ${skipped}`);
  info.push(`Текстуры: ${texs.length - lost.size} из ${texs.length}${hires ? ` (в высоком разрешении ${hires})` : ''}${palette ? '' : ' — палитра pics/colormap.pcx не найдена'}`);
  if (lost.size) info.push(`Не найдено текстур: ${lost.size} (${[...lost].slice(0, 5).join(', ')}${lost.size > 5 ? '…' : ''}) — откройте pak0.pak или «Папку игры» (baseq2)`);
  if (built.lightmap) info.push(`Освещение RGB: граней ${built.lit}, атлас ${built.lightmap.width}×${built.lightmap.height}`);
  if (skyFaces) info.push(`Грани неба: ${skyFaces} — скрыты по умолчанию`);

  const B = new LevelBuilder();
  const protos = new Map<string, { pi: number; parts: Mesh[] } | null>(), missing = new Set<string>();
  let placed = 0;
  for (const e of ents) {
    const path = q2EntityModel(e);
    if (!path) continue;
    let pr = protos.get(path);
    if (pr === undefined) {
      pr = null;
      try {
        const data = await ctx.readPath(path);
        if (data) {
          const parts = loadMd2(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer).meshes
            .map((m) => staticPart({ ...m, name: path.split('/').slice(-2, -1)[0] ?? path, texture: m.texture || path.replace(/tris\.md2$/, 'skin.pcx') }, built.lightmap ? built.unlitUV : null));
          if (parts.length) pr = { pi: B.proto(path, parts, 'entity', () => `модель · ${path.replace(/^models\//, '').replace(/\/tris\.md2$/, '')}`), parts };
        }
      } catch { /* missing */ }
      if (!pr) missing.add(path);
      protos.set(path, pr);
    }
    if (!pr) continue;
    B.place(pr.pi, pr.parts, angleMatrix(entAngles(e), vec3(e.get('origin'))), e.get('targetname') || e.get('classname') || path, e.get('classname') ?? 'entity');
    placed++;
  }
  const props = B.build();
  if (placed) info.push(`Модели сущностей (MD2): ${placed} (разных ${[...protos.values()].filter(Boolean).length})`);
  if (missing.size) info.push(`Не найдено моделей: ${missing.size} (${[...missing].slice(0, 4).join(', ')}${missing.size > 4 ? '…' : ''})`);
  const world = ents.find((e) => e.get('classname') === 'worldspawn');
  if (world?.get('message')) info.push(`Уровень: ${world.get('message')}`);
  const all = [...built.meshes, ...props];
  if (!all.length) throw new Error(`${main.name}: нет видимой геометрии`);
  const solid = all.filter((m) => !m.defaultHidden);
  // 2D sky: worldspawn "sky" -> env/<sky><side>.tga (.pcx for the software renderer, .png in the rerelease)
  const skyName = (world?.get('sky') ?? '').toLowerCase().trim();
  if (skyName && solid.length) {
    const found = new Map<string, string>();
    for (const side of ['ft', 'rt', 'bk', 'lf', 'up', 'dn'])
      for (const ext of ['tga', 'png', 'pcx']) { const p = `env/${skyName}${side}.${ext}`; if (await ctx.readPath(p)) { found.set(side, p); break; } }
    const cube = skyCube(boundsOf(solid), skyName, (side) => found.get(side) ?? null, built.lightmap ? built.unlitUV : null);
    all.push(...cube);
    info.push(cube.length ? `Небо: ${skyName} — куб «небо · …» вокруг карты (${cube.length} сторон), по умолчанию скрыт` : `Небо: ${skyName} (env/${skyName}*.tga/.pcx не найдены)`);
  }
  return { meshes: all, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(solid.length ? solid : all), flipZ: false, defaultZUp: true, cameraYaw: 0, info,
    ...(built.lightmap ? { lightmap: built.lightmap } : {}) };
}

