// id Tech 3 maps: IBSP 46 (Quake III Arena, Team Arena) and 47 (Return to Castle Wolfenstein, Wolfenstein: Enemy
// Territory, Quake Live). Planar faces and triangle soups as is, Bézier patches tessellated, flares skipped;
// textures through the shader scripts (scripts/*.shader), 128×128 lightmaps packed into one atlas (shifted by
// overbright bits as tr_bsp.c does), brush entities, MD3 / MDC models of point entities.
import { boundsOf } from '@gmvjs/core/geometry';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Lightmap, Mesh, Model, VFile } from '@gmvjs/core/types';
import { angleMatrix, entAngles, parseEntities, staticPart, vec3, type Ent } from '@gmvjs/idtech2/bspcommon';
import { parseShaders, type Q3Shader } from './shader';

const SURF_NODRAW = 0x80, SURF_SKY = 0x4;
const MST = { PLANAR: 1, PATCH: 2, TRIANGLE_SOUP: 3, FLARE: 4 } as const;
const HIDDEN_CLASS = /^(trigger_|func_group|func_ladder)/;
/** Shaders that are compile-time tools. */
const TOOL = /^textures\/(common|system)\/(caulk|clip|nodraw|trigger|hint|skip|origin|areaportal|clusterportal|donotenter|botclip|weapclip|playerclip|full_?clip|nodrawnonsolid|lightgrid|monsterclip|ai_nosight|nodrop|cushion|slick|invisible|mirror1?)$/;

/** Shader scripts of all open archives (cached per archive set). */
const cache = new WeakMap<object, Promise<Map<string, Q3Shader>>>();
export function loadShaders(ctx: LoadContext): Promise<Map<string, Q3Shader>> {
  const key = ctx.archives[0] ?? ctx;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const m = new Map<string, Q3Shader>();
      for (const a of ctx.archives)
        for (const e of a.entries)
          if (e.path.startsWith('scripts/') && e.path.endsWith('.shader')) {
            try { parseShaders(new TextDecoder('latin1').decode(await a.read(e)), m); } catch { /* skip */ }
          }
      return m;
    })();
    cache.set(key, p);
  }
  return p;
}

/** Quake III point entities → models (items and weapons; RTCW / ET props carry "model"). */
export function q3EntityModel(e: Ent, version = 46): string | null {
  const mdl = e.get('model') ?? e.get('model2');
  if (mdl && /\.(md3|mdc)$/i.test(mdl)) return mdl.toLowerCase().replace(/\\/g, '/');
  // the item table is Quake III's; RTCW / ET items use other models (set by their game code)
  if (version !== 46) return null;
  const cls = (e.get('classname') ?? '').toLowerCase();
  const M: Record<string, string> = {
    weapon_shotgun: 'weapons2/shotgun/shotgun', weapon_machinegun: 'weapons2/machinegun/machinegun', weapon_grenadelauncher: 'weapons2/grenadel/grenadel',
    weapon_rocketlauncher: 'weapons2/rocketl/rocketl', weapon_lightning: 'weapons2/lightning/lightning', weapon_railgun: 'weapons2/railgun/railgun',
    weapon_plasmagun: 'weapons2/plasma/plasma', weapon_bfg: 'weapons2/bfg/bfg', weapon_gauntlet: 'weapons2/gauntlet/gauntlet',
    ammo_shells: 'powerups/ammo/shotgunam', ammo_bullets: 'powerups/ammo/machinegunam', ammo_grenades: 'powerups/ammo/grenadeam', ammo_cells: 'powerups/ammo/plasmaam',
    ammo_lightning: 'powerups/ammo/lightningam', ammo_rockets: 'powerups/ammo/rocketam', ammo_slugs: 'powerups/ammo/railgunam', ammo_bfg: 'powerups/ammo/bfgam',
    item_armor_shard: 'powerups/armor/shard', item_armor_combat: 'powerups/armor/armor_yel', item_armor_body: 'powerups/armor/armor_red',
    item_health_small: 'powerups/health/small_cross', item_health: 'powerups/health/medium_cross', item_health_large: 'powerups/health/large_cross', item_health_mega: 'powerups/health/mega_cross',
    item_quad: 'powerups/instant/quad', item_enviro: 'powerups/instant/enviro', item_haste: 'powerups/instant/haste', item_invis: 'powerups/instant/invis',
    item_regen: 'powerups/instant/regen', item_flight: 'powerups/instant/flight', holdable_teleporter: 'powerups/holdable/teleporter', holdable_medkit: 'powerups/holdable/medkit',
    team_ctf_redflag: 'flags/r_flag', team_ctf_blueflag: 'flags/b_flag',
  };
  return M[cls] ? `models/${M[cls]}.md3` : null;
}

interface DV { p: number[]; st: number[]; lm: number[]; n: number[] }

/** Biquadratic Bézier patch (width × height control points, odd) → grid vertices and triangles. */
export function tessellatePatch(ctrl: DV[], w: number, h: number, level = 8): { verts: DV[]; idx: number[] } {
  const verts: DV[] = [], idx: number[] = [];
  if (w < 3 || h < 3 || !(w & 1) || !(h & 1)) return { verts, idx };
  const L = level + 1;
  const lerp3 = (a: number[], b: number[], c: number[], t: number) => a.map((v, k) => (1 - t) * (1 - t) * v + 2 * (1 - t) * t * b[k]! + t * t * c[k]!);
  const lerpDV = (a: DV, b: DV, c: DV, t: number): DV => ({ p: lerp3(a.p, b.p, c.p, t), st: lerp3(a.st, b.st, c.st, t), lm: lerp3(a.lm, b.lm, c.lm, t), n: lerp3(a.n, b.n, c.n, t) });
  for (let py = 0; py + 2 < h; py += 2)
    for (let px = 0; px + 2 < w; px += 2) {
      const base = verts.length;
      for (let j = 0; j < L; j++) {
        const v = j / level;
        // three rows interpolated along v, then along u
        const col = [0, 1, 2].map((c) => lerpDV(ctrl[py * w + px + c]!, ctrl[(py + 1) * w + px + c]!, ctrl[(py + 2) * w + px + c]!, v));
        for (let i = 0; i < L; i++) {
          const d = lerpDV(col[0]!, col[1]!, col[2]!, i / level);
          const l = Math.hypot(d.n[0]!, d.n[1]!, d.n[2]!) || 1;
          d.n = d.n.map((x) => x / l);
          verts.push(d);
        }
      }
      for (let j = 0; j < level; j++)
        for (let i = 0; i < level; i++) {
          const a = base + j * L + i, b = a + 1, c = a + L, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
    }
  return { verts, idx };
}

export async function loadQ3Bsp(main: VFile, ctx: LoadContext): Promise<Model> {
  const buf = await main.arrayBuffer(), dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (buf.byteLength < 8 + 17 * 8 || dv.getUint32(0, true) !== 0x50534249) throw new Error('Не IBSP');
  const version = dv.getInt32(4, true);
  if (version !== 46 && version !== 47) throw new Error(`IBSP версии ${version}: id Tech 3 — это 46 (Quake III) и 47 (RTCW, ET)`);
  const I = (o: number) => dv.getInt32(o, true), F = (o: number) => dv.getFloat32(o, true);
  const lumps: Array<[number, number]> = [];
  for (let i = 0; i < 17; i++) { const o = I(8 + i * 8), l = I(12 + i * 8); lumps.push(o > 0 && l > 0 && o + l <= buf.byteLength ? [o, l] : [0, 0]); }
  const [enO, enL] = lumps[0]!, [shO, shL] = lumps[1]!, [mO, mL] = lumps[7]!, [vO, vL] = lumps[10]!, [iO, iL] = lumps[11]!, [sO, sL] = lumps[13]!, [lmO, lmL] = lumps[14]!;
  let entText = '';
  for (let p = enO; p < enO + enL && u8[p]; p++) entText += String.fromCharCode(u8[p]!);
  const ents = parseEntities(entText);
  const world = ents.find((e) => e.get('classname') === 'worldspawn');
  const info: string[] = [];
  const shaders = await loadShaders(ctx);

  // shaders of the map
  const nShaders = Math.floor(shL / 72);
  const shName: string[] = [], shFlags: number[] = [];
  for (let i = 0; i < nShaders; i++) {
    let s = '';
    for (let k = 0; k < 64 && u8[shO + i * 72 + k]; k++) s += String.fromCharCode(u8[shO + i * 72 + k]!);
    shName.push(s.toLowerCase().replace(/\\/g, '/'));
    shFlags.push(I(shO + i * 72 + 64));
  }

  // lightmaps: 128×128 RGB in the BSP, or external maps/<name>/lm_NNNN.tga (q3map2 -external: ET) → one atlas;
  // overbright shift by 1 with colour normalisation (R_ColorShiftLightingBytes)
  const tiles: Array<(x: number, y: number) => [number, number, number]> = [];
  let S = 128, external = false;
  const nInternal = Math.floor(lmL / (128 * 128 * 3));
  for (let l = 0; l < nInternal; l++) { const src = lmO + l * 128 * 128 * 3; tiles.push((x, y) => { const q = src + (y * 128 + x) * 3; return [u8[q]!, u8[q + 1]!, u8[q + 2]!]; }); }
  if (!nInternal) {
    const dir = (main.path ?? main.name).replace(/\.bsp$/i, '').toLowerCase();
    const { decodeTGA } = await import('@gmvjs/core/images/tga');
    for (let l = 0; l < 4096; l++) {
      const b = await ctx.readPath(`${dir}/lm_${String(l).padStart(4, '0')}.tga`);
      if (!b) break;
      let img;
      try { img = decodeTGA(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); } catch { break; }
      if (!img.rgba) break;
      if (!l) S = img.width;
      // tiles of another size are resampled to the first one's
      const px = img.rgba, w = img.width, h = img.height, kx = w / S, ky = h / S;
      tiles.push((x, y) => { const q = (Math.min(h - 1, (y * ky) | 0) * w + Math.min(w - 1, (x * kx) | 0)) * 4; return [px[q]!, px[q + 1]!, px[q + 2]!]; });
      external = true;
    }
  }
  const nLm = tiles.length;
  const perRow = Math.max(1, Math.floor(4096 / S)), atlasW = nLm ? Math.min(nLm, perRow) * S : 0;
  const atlasH = nLm ? 1 << Math.ceil(Math.log2(Math.ceil(nLm / perRow) * S + 4)) : 0;
  let lightmap: Lightmap | null = null;
  // the "unlit" texel lives in the bottom row (reserved 4 px)
  const unlit: [number, number] = [1.5 / (atlasW || 1), (atlasH - 2.5) / (atlasH || 1)];
  if (nLm && atlasH <= 8192) {
    const data = new Uint8Array(atlasW * atlasH * 3);
    for (let y = atlasH - 4; y < atlasH; y++) for (let x = 0; x < 4; x++) data.fill(128, (y * atlasW + x) * 3, (y * atlasW + x) * 3 + 3);
    tiles.forEach((tile, l) => {
      const ox = (l % perRow) * S, oy = Math.floor(l / perRow) * S;
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const [r0, g0, b0] = tile(x, y), o = ((oy + y) * atlasW + ox + x) * 3;
          let r = r0 << 1, g = g0 << 1, b = b0 << 1;
          const mx = Math.max(r, g, b);
          if (mx > 255) { r = (r * 255 / mx) | 0; g = (g * 255 / mx) | 0; b = (b * 255 / mx) | 0; }
          data[o] = r; data[o + 1] = g; data[o + 2] = b;
        }
    });
    lightmap = { width: atlasW, height: atlasH, data, rgb: true, scale: 2 };
  }
  const lmUV = (num: number, s: number, t: number): [number, number] => {
    if (!lightmap || num < 0 || num >= nLm) return unlit;
    return [((num % perRow) * S + s * S) / atlasW, (Math.floor(num / perRow) * S + t * S) / atlasH];
  };

  const drawVert = (i: number): DV => {
    const o = vO + i * 44;
    return { p: [F(o), F(o + 4), F(o + 8)], st: [F(o + 12), F(o + 16)], lm: [F(o + 20), F(o + 24)], n: [F(o + 28), F(o + 32), F(o + 36)] };
  };
  const nVerts = Math.floor(vL / 44), nIdx = Math.floor(iL / 4), nSurf = Math.floor(sL / 104), nModels = Math.floor(mL / 40);

  // brush models drawn: world + brush entities (offset by origin when they have one)
  const draws: Array<{ model: number; off: number[]; hidden: boolean }> = [{ model: 0, off: [0, 0, 0], hidden: false }];
  for (const e of ents) {
    const m = /^\*(\d+)$/.exec(e.get('model') ?? '');
    if (m) draws.push({ model: +m[1]!, off: vec3(e.get('origin')), hidden: HIDDEN_CLASS.test(e.get('classname') ?? '') });
  }

  interface Batch { pos: number[]; nor: number[]; uv: number[]; uv2: number[]; idx: number[]; shader: string; sh: Q3Shader | undefined; hidden: boolean }
  const batches = new Map<string, Batch>();
  let patches = 0, skipped = 0, faces = 0, flares = 0;
  const missingShaders = new Set<string>();
  const done = new Set<number>();
  for (const d of draws) {
    if (d.model >= nModels) continue;
    const first = I(mO + d.model * 40 + 24), num = I(mO + d.model * 40 + 28);
    for (let si = first; si < first + num && si < nSurf; si++) {
      if (done.has(si)) continue;
      done.add(si);
      const o = sO + si * 104, shader = I(o), type = I(o + 8);
      const firstVert = I(o + 12), numVerts = I(o + 16), firstIndex = I(o + 20), numIndexes = I(o + 24), lmNum = I(o + 28);
      if (type === MST.FLARE) { flares++; continue; }
      const name = shName[shader] ?? '', sh = shaders.get(name), flags = shFlags[shader] ?? 0;
      if (flags & SURF_NODRAW || sh?.parms.has('nodraw') || TOOL.test(name)) { skipped++; continue; }
      if (!sh) missingShaders.add(name);
      const sky = !!(flags & SURF_SKY) || !!sh?.sky;
      const hidden = d.hidden || sky || !!sh?.additive;
      const key = `${name}|${hidden ? 1 : 0}`;
      let b = batches.get(key);
      if (!b) { b = { pos: [], nor: [], uv: [], uv2: [], idx: [], shader: name, sh, hidden }; batches.set(key, b); }
      const push = (v: DV) => {
        b!.pos.push(v.p[0]! + d.off[0]!, v.p[1]! + d.off[1]!, v.p[2]! + d.off[2]!);
        b!.nor.push(v.n[0]!, v.n[1]!, v.n[2]!);
        b!.uv.push(v.st[0]!, v.st[1]!);
        const l = lmUV(lmNum, v.lm[0]!, v.lm[1]!);
        b!.uv2.push(l[0], l[1]);
      };
      const base = b.pos.length / 3;
      if (type === MST.PATCH) {
        const w = I(o + 96), h = I(o + 100);
        if (firstVert + w * h > nVerts) { skipped++; continue; }
        const ctrl: DV[] = [];
        for (let k = 0; k < w * h; k++) ctrl.push(drawVert(firstVert + k));
        const t = tessellatePatch(ctrl, w, h);
        for (const v of t.verts) push(v);
        // id winding is clockwise: flip
        for (let k = 0; k < t.idx.length; k += 3) b.idx.push(base + t.idx[k]!, base + t.idx[k + 2]!, base + t.idx[k + 1]!);
        patches++;
      } else {
        if (firstVert + numVerts > nVerts || firstIndex + numIndexes > nIdx) { skipped++; continue; }
        for (let k = 0; k < numVerts; k++) push(drawVert(firstVert + k));
        for (let k = 0; k + 2 < numIndexes; k += 3)
          b.idx.push(base + I(iO + (firstIndex + k) * 4), base + I(iO + (firstIndex + k + 2) * 4), base + I(iO + (firstIndex + k + 1) * 4));
      }
      faces++;
    }
  }
  const meshes: Mesh[] = [];
  for (const b of batches.values()) {
    if (!b.idx.length) continue;
    const nv = b.pos.length / 3;
    const tex = b.sh?.map || b.shader;
    meshes.push({
      name: `карта · ${b.shader.replace(/^textures\//, '')}`, texture: tex, material: b.shader,
      vertexCount: nv, pos: Float32Array.from(b.pos), nor: Float32Array.from(b.nor), uv: Float32Array.from(b.uv),
      ...(lightmap ? { uv2: Float32Array.from(b.uv2) } : {}),
      ...(b.sh?.alpha ? { alphaTest: true } : {}),
      ...(b.hidden ? { defaultHidden: true } : {}),
      bone: new Float32Array(0), weight: new Float32Array(0), indices: nv > 65535 ? Uint32Array.from(b.idx) : Uint16Array.from(b.idx), skinned: false,
    } as Mesh);
  }
  const game = version === 46 ? 'Quake III' : 'RTCW / ET';
  info.push(`id Tech 3 BSP ${version} (${game}): ${main.name} — поверхностей ${faces.toLocaleString('ru')} (патчей ${patches}), мешей ${meshes.length}, служебных пропущено ${skipped}${flares ? `, вспышек ${flares}` : ''}`);
  info.push(`Шейдеры: найдено скриптов для ${shaders.size} имён; без скрипта ${missingShaders.size} — текстура берётся по имени шейдера`);
  if (lightmap) info.push(`Освещение: ${nLm} карт ${S}×${S}${external ? ' (внешние lm_*.tga)' : ''} → атлас ${atlasW}×${atlasH}`);
  else info.push('Карт освещения нет — ни в BSP, ни рядом (maps/<карта>/lm_*.tga)');
  const hiddenN = meshes.filter((m) => m.defaultHidden).length;
  if (hiddenN) info.push(`Скрыто по умолчанию: ${hiddenN} мешей — небо, аддитивные эффекты (свечения, лучи), триггеры`);

  // point entity models (MD3 / MDC)
  const B = new LevelBuilder();
  const protos = new Map<string, { pi: number; parts: Mesh[] } | null>(), missing = new Set<string>();
  let placed = 0;
  for (const e of ents) {
    // misc_model is baked into the BSP by q3map
    if (/^\*/.test(e.get('model') ?? '') || e.get('classname') === 'misc_model') continue;
    const path = q3EntityModel(e, version);
    if (!path) continue;
    let pr = protos.get(path);
    if (pr === undefined) {
      pr = null;
      try {
        const data = await ctx.readPath(path) ?? (path.endsWith('.md3') ? await ctx.readPath(path.replace(/\.md3$/, '.mdc')) : null);
        if (data) {
          const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
          const isMdc = new DataView(ab).getUint32(0, true) === 0x43504449;
          const m = isMdc ? (await import('./mdc')).loadMdc(ab) : (await import('./md3')).loadMd3(ab);
          const parts = m.meshes.map((p) => {
            const sh = shaders.get(p.texture.toLowerCase().replace(/\.(tga|jpg)$/, ''));
            return staticPart({ ...p, name: path.split('/').pop()!, material: p.texture, texture: sh?.map || p.texture.replace(/\.(tga|jpg)$/i, ''), ...(sh?.alpha ? { alphaTest: true } : {}) }, lightmap ? unlit : null);
          });
          if (parts.length) pr = { pi: B.proto(path, parts, 'entity', (q) => `модель · ${path.split('/').pop()} · ${q.texture.split('/').pop()}`), parts };
        }
      } catch { /* missing */ }
      if (!pr) missing.add(path);
      protos.set(path, pr);
    }
    if (!pr) continue;
    const scale = +(e.get('modelscale') ?? 1) || 1;
    B.place(pr.pi, pr.parts, angleMatrix(entAngles(e), vec3(e.get('origin')), scale), e.get('targetname') || e.get('classname') || path, e.get('classname') ?? 'entity');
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
    ...(lightmap ? { lightmap } : {}) };
}
