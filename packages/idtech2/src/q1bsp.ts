// Quake BSP maps: version 29 and the extended BSP2 / 2PSB (32-bit faces and edges; Quake rerelease, mods).
// Brush geometry by texture with embedded miptex textures (gfx/palette.lmp), the lightmap (brightness,
// or RGB from maps/<name>.lit), brush entities, point-entity models (progs/*.mdl, item boxes maps/b_*.bsp)
// and the sky (back layer of sky* textures, hidden by default).
import { boundsOf } from '@gmvjs/core/geometry';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Mesh, Model, VFile } from '@gmvjs/core/types';
import { angleMatrix, buildFaces, entAngles, paletteImage, parseEntities, staticPart, vec3, type BspFace, type BspTex, type Ent } from './bspcommon';
import { loadMdl } from './models';

const TEX_SPECIAL = 1;
/** Compile tool textures that the game does not draw. */
const TOOL_TEX = /^(trigger|clip|skip|hint|null|origin|nodraw|aaatrigger)$/;
/** Brush entities that are never visible. */
const HIDDEN_CLASS = /^(trigger_|func_ladder|func_clip|func_nodraw)/;

/** Point entities → their models (the classic progs + item boxes). */
export function q1EntityModel(e: Ent): string | null {
  const cls = (e.get('classname') ?? '').toLowerCase(), sf = +(e.get('spawnflags') ?? 0) || 0;
  const mdl = e.get('model');
  if (mdl && /\.(mdl|bsp)$/i.test(mdl) && !mdl.startsWith('*')) return mdl.toLowerCase();
  const big = sf & 1 ? '1' : '0';
  const T: Record<string, string> = {
    monster_army: 'soldier', monster_dog: 'dog', monster_ogre: 'ogre', monster_ogre_marksman: 'ogre', monster_knight: 'knight', monster_hell_knight: 'hknight',
    monster_wizard: 'wizard', monster_demon1: 'demon', monster_shambler: 'shambler', monster_zombie: 'zombie', monster_enforcer: 'enforcer', monster_fish: 'fish',
    monster_shalrath: 'shalrath', monster_tarbaby: 'tarbaby', monster_boss: 'boss', monster_oldone: 'oldone',
    weapon_supershotgun: 'g_shot', weapon_nailgun: 'g_nail', weapon_supernailgun: 'g_nail2', weapon_grenadelauncher: 'g_rock', weapon_rocketlauncher: 'g_rock2', weapon_lightning: 'g_light',
    item_armor1: 'armor', item_armor2: 'armor', item_armorinv: 'armor',
    item_artifact_super_damage: 'quaddama', item_artifact_invulnerability: 'invulner', item_artifact_envirosuit: 'suit', item_artifact_invisibility: 'invisibl',
    item_sigil: 'end1', light_torch_small_walltorch: 'flame', light_flame_large_yellow: 'flame2', light_flame_small_yellow: 'flame2', light_flame_small_white: 'flame2',
  };
  if (T[cls]) return `progs/${T[cls]}.mdl`;
  if (cls === 'item_key1') return 'progs/w_s_key.mdl';
  if (cls === 'item_key2') return 'progs/w_g_key.mdl';
  if (cls === 'item_health') return `maps/${sf & 1 ? 'b_bh10' : sf & 2 ? 'b_bh100' : 'b_bh25'}.bsp`;
  const ammo: Record<string, string> = { item_shells: 'b_shell', item_spikes: 'b_nail', item_rockets: 'b_rock', item_cells: 'b_batt' };
  if (ammo[cls]) return `maps/${ammo[cls]}${big}.bsp`;
  if (cls === 'misc_explobox') return 'maps/b_explob.bsp';
  if (cls === 'misc_explobox2') return 'maps/b_exbox2.bsp';
  return null;
}

interface Parsed {
  u8: Uint8Array; dv: DataView; bsp2: boolean; lumps: Array<[number, number]>;
  ents: Ent[]; texs: BspTex[]; nModels: number;
  face(i: number): { plane: number; side: number; firstEdge: number; numEdges: number; texinfo: number; style0: number; lightofs: number };
  nFaces: number;
}

export function parseQ1(buf: ArrayBuffer, palette: Uint8Array | null): Parsed {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (buf.byteLength < 124) throw new Error('Не Quake BSP');
  const magic = dv.getUint32(0, true);
  const bsp2 = magic === 0x32505342 /* BSP2 */ || magic === 0x42535032 /* 2PSB */;
  if (!bsp2 && magic !== 29) throw new Error(magic === 30 ? 'BSP v30 — это GoldSrc (Half-Life)' : magic === 0x50534249 ? 'IBSP — это Quake II / III' : 'Не Quake BSP (нужна версия 29 или BSP2)');
  const I = (o: number) => dv.getInt32(o, true);
  const lumps: Array<[number, number]> = [];
  for (let i = 0; i < 15; i++) { const o = I(4 + i * 8), l = I(8 + i * 8); lumps.push(o > 0 && l > 0 && o + l <= buf.byteLength ? [o, l] : [0, 0]); }
  const [enO, enL] = lumps[0]!, [txO, txL] = lumps[2]!, [fO, fL] = lumps[7]!, [, mL] = lumps[14]!;
  let entText = '';
  for (let p = enO; p < enO + enL && u8[p]; p++) entText += String.fromCharCode(u8[p]!);
  const texs: BspTex[] = [];
  if (txL >= 4) {
    const n = I(txO);
    for (let i = 0; i < n && 8 + i * 4 <= txL; i++) {
      const off = I(txO + 4 + i * 4), b = txO + off;
      if (off < 0 || b + 40 > txO + txL) { texs.push({ name: '', width: 64, height: 64, image: null }); continue; }
      let name = '';
      for (let k = 0; k < 16 && u8[b + k]; k++) name += String.fromCharCode(u8[b + k]!);
      const w = dv.getUint32(b + 16, true), h = dv.getUint32(b + 20, true), o0 = dv.getUint32(b + 24, true);
      let image = null;
      if (o0 && w && h && w <= 4096 && h <= 4096 && b + o0 + w * h <= txO + txL) {
        const lower = name.toLowerCase();
        if (lower.startsWith('sky') && w >= 2) {
          // back layer: the right half
          const hw = w >> 1, px = new Uint8Array(hw * h);
          for (let y = 0; y < h; y++) px.set(u8.subarray(b + o0 + y * w + hw, b + o0 + y * w + w), y * hw);
          image = paletteImage(px, hw, h, palette);
        } else image = paletteImage(u8.subarray(b + o0, b + o0 + w * h), w, h, palette, name.startsWith('{') ? 255 : -1);
      }
      texs.push({ name, width: w || 64, height: h || 64, image });
    }
  }
  const nFaces = Math.floor(fL / (bsp2 ? 28 : 20));
  const face = (i: number) => {
    const o = fO + i * (bsp2 ? 28 : 20);
    return bsp2
      ? { plane: I(o), side: I(o + 4), firstEdge: I(o + 8), numEdges: I(o + 12), texinfo: I(o + 16), style0: u8[o + 20]!, lightofs: I(o + 24) }
      : { plane: dv.getUint16(o, true), side: dv.getUint16(o + 2, true), firstEdge: I(o + 4), numEdges: dv.getUint16(o + 8, true), texinfo: dv.getUint16(o + 10, true), style0: u8[o + 12]!, lightofs: I(o + 16) };
  };
  return { u8, dv, bsp2, lumps, ents: parseEntities(entText), texs, nModels: Math.floor(mL / 64), face, nFaces };
}

interface Draw { model: number; off: number[]; hidden: boolean; alpha: number }

/** Faces of the given brush models → BspFace list. */
function q1Faces(P: Parsed, draws: Draw[], withLight: boolean): { faces: BspFace[]; skipped: number } {
  const { dv, u8, lumps, bsp2 } = P;
  const I = (o: number) => dv.getInt32(o, true), F = (o: number) => dv.getFloat32(o, true);
  const [pO] = lumps[1]!, [vO] = lumps[3]!, [tiO, tiL] = lumps[6]!, [eO] = lumps[12]!, [seO] = lumps[13]!, [mO] = lumps[14]!;
  const nTexinfo = Math.floor(tiL / 40);
  const edgeVert = (se: number) => { const e = I(seO + se * 4), a = Math.abs(e); return bsp2 ? dv.getUint32(eO + a * 8 + (e < 0 ? 4 : 0), true) : dv.getUint16(eO + a * 4 + (e < 0 ? 2 : 0), true); };
  const faces: BspFace[] = [];
  let skipped = 0;
  const done = new Set<number>();
  for (const d of draws) {
    if (d.model >= P.nModels) continue;
    const first = I(mO + d.model * 64 + 56), num = I(mO + d.model * 64 + 60);
    for (let fi = first; fi < first + num && fi < P.nFaces; fi++) {
      if (done.has(fi)) continue;
      done.add(fi);
      const f = P.face(fi);
      if (f.texinfo >= nTexinfo || f.numEdges < 3) { skipped++; continue; }
      const ti = tiO + f.texinfo * 40, texIndex = I(ti + 32), flags = I(ti + 36), tex = P.texs[texIndex];
      const lname = (tex?.name ?? '').toLowerCase();
      if (!tex || !tex.name || TOOL_TEX.test(lname)) { skipped++; continue; }
      const n = [F(pO + f.plane * 20), F(pO + f.plane * 20 + 4), F(pO + f.plane * 20 + 8)];
      if (f.side) for (let k = 0; k < 3; k++) n[k] = -n[k]!;
      const verts: number[][] = [];
      for (let k = 0; k < f.numEdges; k++) { const v = edgeVert(f.firstEdge + k); verts.push([F(vO + v * 12) + d.off[0]!, F(vO + v * 12 + 4) + d.off[1]!, F(vO + v * 12 + 8) + d.off[2]!]); }
      const sv = [F(ti), F(ti + 4), F(ti + 8), F(ti + 12)], tv = [F(ti + 16), F(ti + 20), F(ti + 24), F(ti + 28)];
      // texture axes are in the brush model's space: shift by the entity offset
      sv[3] = sv[3]! - (sv[0]! * d.off[0]! + sv[1]! * d.off[1]! + sv[2]! * d.off[2]!);
      tv[3] = tv[3]! - (tv[0]! * d.off[0]! + tv[1]! * d.off[1]! + tv[2]! * d.off[2]!);
      const sky = lname.startsWith('sky'), liquid = lname.startsWith('*');
      const water = liquid && /water|^\*04/.test(lname);
      const alpha = Math.min(d.alpha, water ? 0.6 : 1);
      faces.push({
        verts, normal: n, tex: texIndex, sv, tv,
        light: withLight && !(flags & TEX_SPECIAL) && !sky && f.style0 !== 255 && f.lightofs >= 0 ? f.lightofs : -1,
        group: `${sky ? 'sky' : ''}|${alpha}|${d.hidden ? 1 : 0}`, alpha, alphaTest: tex.name.startsWith('{'), hidden: d.hidden || sky,
      });
    }
  }
  return { faces, skipped };
}

/** Geometry of the world model only, without lighting (item boxes maps/b_*.bsp placed by entities). */
export function q1ModelMeshes(buf: ArrayBuffer, palette: Uint8Array | null, label: string): Mesh[] {
  const P = parseQ1(buf, palette);
  return buildFaces(q1Faces(P, [{ model: 0, off: [0, 0, 0], hidden: false, alpha: 1 }], false).faces, P.texs, null, 1, label).meshes;
}

export async function loadQ1Bsp(main: VFile, ctx: LoadContext): Promise<Model> {
  const buf = await main.arrayBuffer();
  const palette = await ctx.readPath('gfx/palette.lmp');
  const P = parseQ1(buf, palette);
  const info: string[] = [];
  const world = P.ents.find((e) => e.get('classname') === 'worldspawn');
  const draws: Draw[] = [{ model: 0, off: [0, 0, 0], hidden: false, alpha: 1 }];
  for (const e of P.ents) {
    const m = /^\*(\d+)$/.exec(e.get('model') ?? '');
    if (!m) continue;
    const cls = e.get('classname') ?? '';
    const alpha = e.has('alpha') ? Math.max(0.15, Math.min(1, +(e.get('alpha') ?? 1) || 1)) : 1;
    draws.push({ model: +m[1]!, off: vec3(e.get('origin')), hidden: HIDDEN_CLASS.test(cls), alpha });
  }
  // lighting: RGB from maps/<name>.lit (QLIT v1, offsets ×3), otherwise the map's brightness
  const [lO, lL] = P.lumps[8]!;
  let light: Uint8Array | null = lL ? P.u8.subarray(lO, lO + lL) : null, bpp: 1 | 3 = 1;
  const litPath = (main.path ?? main.name).replace(/\.bsp$/i, '.lit');
  const lit = await ctx.readPath(litPath.toLowerCase()) ?? (main.path ? null : await ctx.sibling(main.name.replace(/\.bsp$/i, '.lit')).then((b) => (b ? new Uint8Array(b) : null)));
  if (lit && lit.length >= 8 && lit[0] === 0x51 && lit[1] === 0x4c && lit[2] === 0x49 && lit[3] === 0x54 && lit[4] === 1) { light = lit.subarray(8); bpp = 3; }
  const { faces: raw, skipped } = q1Faces(P, draws, true);
  // RGB offsets are ×3 of the brightness ones
  const faces = bpp === 3 ? raw.map((f) => (f.light >= 0 ? { ...f, light: f.light * 3 } : f)) : raw;
  const built = buildFaces(faces, P.texs, light, bpp, 'карта');
  const meshes = built.meshes;
  info.push(`Quake BSP ${P.bsp2 ? 'BSP2' : 'v29'}: ${main.name} — граней ${faces.length.toLocaleString('ru')}, мешей ${meshes.length}, служебных пропущено ${skipped}`);
  info.push(palette ? 'Палитра: gfx/palette.lmp' : 'Палитра gfx/palette.lmp не найдена — откройте pak0.pak или «Папку игры» (id1): текстуры в градациях серого');
  if (built.lightmap) info.push(`Освещение: ${bpp === 3 ? 'цветное (.lit)' : 'яркость'}, граней ${built.lit}, атлас ${built.lightmap.width}×${built.lightmap.height}`);
  if (meshes.some((m) => m.name.includes('· sky'))) info.push('Небо (текстуры sky*) скрыто по умолчанию — закрывает вид снаружи');

  // point entities: models of monsters, weapons, items; item boxes are small BSP models
  const B = new LevelBuilder();
  const protos = new Map<string, { pi: number; parts: Mesh[] } | null>(), missing = new Set<string>();
  const unlit = built.lightmap ? built.unlitUV : null;
  let placed = 0;
  for (const e of P.ents) {
    const path = q1EntityModel(e);
    if (!path) continue;
    let pr = protos.get(path);
    if (pr === undefined) {
      pr = null;
      try {
        const data = await ctx.readPath(path);
        if (data) {
          const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
          const parts = path.endsWith('.bsp') ? q1ModelMeshes(ab, palette, path.split('/').pop()!) : loadMdl(ab, palette).meshes.map((m) => ({ ...m, name: path.split('/').pop()!, texture: path }));
          const fixed = parts.map((p) => staticPart(p, unlit));
          if (fixed.length) pr = { pi: B.proto(path, fixed, 'entity', (q) => `модель · ${q.texture.split('/').pop()}`), parts: fixed };
        }
      } catch { /* missing below */ }
      if (!pr) missing.add(path);
      protos.set(path, pr);
    }
    if (!pr) continue;
    B.place(pr.pi, pr.parts, angleMatrix(entAngles(e), vec3(e.get('origin'))), e.get('targetname') || e.get('classname') || path, e.get('classname') ?? 'entity');
    placed++;
  }
  const props = B.build();
  if (placed) info.push(`Модели сущностей: ${placed} (разных ${[...protos.values()].filter(Boolean).length})`);
  if (missing.size) info.push(`Не найдено моделей: ${missing.size} (${[...missing].slice(0, 4).join(', ')}${missing.size > 4 ? '…' : ''})`);
  if (world?.get('message')) info.push(`Уровень: ${world.get('message')}`);
  const all = [...meshes, ...props];
  if (!all.length) throw new Error(`${main.name}: нет видимой геометрии`);
  const solid = all.filter((m) => !m.defaultHidden);
  return { meshes: all, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(solid.length ? solid : all), flipZ: false, defaultZUp: true, cameraYaw: 0, info,
    ...(built.lightmap ? { lightmap: built.lightmap } : {}) };
}
