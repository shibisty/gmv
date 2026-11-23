// GoldSrc BSP v30 maps (Half-Life 1, Counter-Strike 1.6, Day of Defeat…): brush geometry by texture,
// textures from the map itself and from the WAD3 libraries listed in worldspawn "wad", the RGB lightmap,
// brush entities with their render modes, studio models of point entities, the 2D sky (gfx/env).
import { boundsOf } from '@gmvjs/core/geometry';
import { decodeTGA } from '@gmvjs/core/images/tga';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import { NodeSkeleton } from '@gmvjs/core/skeleton';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { DecodedImage, Mesh, Model, VFile } from '@gmvjs/core/types';
import { loadGoldsrc } from './mdl';
import { readSprite } from './spr';
import { decodeMiptex, readWad, texKey, type Wad } from './wad';

/** texinfo flag: sky/water/liquids — no lightmap. */
const TEX_SPECIAL = 1;
/** Textures that are not drawn by the game (compile tools, triggers, sky is drawn as the skybox). */
const TOOL_TEX = /^(aaatrigger|clip|null|origin|skip|hint|bevel|sky|black_hidden|noclip|translucent)$/;
/** Brush entities that are never visible. */
const HIDDEN_CLASS = /^(trigger_|func_buyzone|func_bomb_target|func_hostage_rescue|func_vip_safetyzone|func_escapezone|func_ladder|func_monsterclip|func_mortar_field|func_friction|env_bubbles|func_clip|func_traincontrols|func_tankcontrols|game_zone_player|func_weaponcheck)/;

type Ent = Map<string, string>;
function parseEntities(text: string): Ent[] {
  const out: Ent[] = [];
  for (const block of text.match(/\{[^{}]*\}/g) ?? []) {
    const e: Ent = new Map();
    for (const m of block.matchAll(/"([^"]*)"\s+"([^"]*)"/g)) if (!e.has(m[1]!.toLowerCase())) e.set(m[1]!.toLowerCase(), m[2]!);
    out.push(e);
  }
  return out;
}
const vec = (s: string | undefined): number[] => { const v = (s ?? '').trim().split(/\s+/).map(Number); return v.length >= 3 && v.every(Number.isFinite) ? v.slice(0, 3) : [0, 0, 0]; };

/** Quake angles (pitch, yaw, roll in degrees) + translation -> 4×4 by columns. */
function angleMatrix(ang: number[], org: number[]): number[] {
  const r = Math.PI / 180, [p, y, rl] = [ang[0]! * r, ang[1]! * r, ang[2]! * r];
  const sp = Math.sin(p), cp = Math.cos(p), sy = Math.sin(y), cy = Math.cos(y), sr = Math.sin(rl), cr = Math.cos(rl);
  return [cp * cy, cp * sy, -sp, 0,
    sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, sr * cp, 0,
    cr * sp * cy + sr * sy, cr * sp * sy - sr * cy, cr * cp, 0,
    org[0]!, org[1]!, org[2]!, 1];
}

interface Batch { pos: number[]; nor: number[]; uv: number[]; uv2: number[]; idx: number[]; alpha: number }
interface Tex { name: string; width: number; height: number; image: DecodedImage | null }

/** Mod folder of the map ("…/cstrike/") and the base game ("…/valve/") next to it: where WADs, models and gfx are looked up first. */
function searchDirs(main: VFile): string[] {
  const p = (main.path ?? '').toLowerCase(), m = /^(.*\/)?([^/]+)\/maps\/[^/]+$/.exec(p);
  if (!m) return [''];
  const root = m[1] ?? '', mod = m[2]!;
  const dirs = [root + mod + '/'];
  // the game's own downloads and HD content, then Half-Life itself
  for (const d of [mod + '_downloads', mod + '_addon', mod + '_hd', 'valve']) if (d !== mod) dirs.push(root + d + '/');
  return dirs;
}

export async function loadGoldsrcBsp(main: VFile, ctx: LoadContext): Promise<Model> {
  const buf = await main.arrayBuffer(), dv = new DataView(buf), u8 = new Uint8Array(buf);
  const version = buf.byteLength >= 124 ? dv.getInt32(0, true) : 0;
  if (version !== 30) throw new Error(version === 29 ? 'BSP v29 — это Quake 1, а не GoldSrc' : 'Не GoldSrc BSP (нужна версия 30)');
  const I = (o: number) => dv.getInt32(o, true), F = (o: number) => dv.getFloat32(o, true), U16 = (o: number) => dv.getUint16(o, true);
  const lumps: Array<[number, number]> = [];
  for (let i = 0; i < 15; i++) {
    const ofs = I(4 + i * 8), len = I(8 + i * 8);
    lumps.push(ofs > 0 && len > 0 && ofs + len <= buf.byteLength ? [ofs, len] : [0, 0]);
  }
  // Half-Life: Blue Shift swaps the entities and planes lumps
  const startsWithBrace = (l: [number, number]) => { for (let p = l[0]; p < l[0] + Math.min(l[1], 64); p++) { const c = u8[p]!; if (c > 32) return c === 0x7b; } return false; };
  if (!startsWithBrace(lumps[0]!) && startsWithBrace(lumps[1]!)) [lumps[0], lumps[1]] = [lumps[1]!, lumps[0]!];
  const [enO, enL] = lumps[0]!, [pO] = lumps[1]!, [txO, txL] = lumps[2]!, [vO, vL] = lumps[3]!;
  const [tiO, tiL] = lumps[6]!, [fO, fL] = lumps[7]!, [lO, lL] = lumps[8]!, [eO] = lumps[12]!, [seO] = lumps[13]!, [mO, mL] = lumps[14]!;
  const nVert = vL / 12, nTexinfo = Math.floor(tiL / 40), nFaces = Math.floor(fL / 20), nModels = Math.floor(mL / 64);
  if (!nFaces || !nVert || !nModels) throw new Error(`${main.name}: в карте нет граней`);
  const info: string[] = [];

  let entText = '';
  for (let p = enO; p < enO + enL && u8[p]; p++) entText += String.fromCharCode(u8[p]!);
  const ents = parseEntities(entText), world = ents.find((e) => e.get('classname') === 'worldspawn');
  const dirs = searchDirs(main);
  /** A game file: the mod folder first, then the base game, then anywhere. */
  const readGame = async (rel: string): Promise<Uint8Array | null> => {
    const r = rel.toLowerCase().replace(/\\/g, '/').replace(/^\/+/, '');
    for (const d of dirs) { const b = await ctx.readPath(d + r); if (b) return b; }
    return ctx.readPath(r);
  };

  // ---------- textures: embedded miptex first, the rest from the WADs ----------
  const texs: Tex[] = [];
  if (txL >= 4) {
    const n = I(txO);
    for (let i = 0; i < n && txO + 4 + i * 4 + 4 <= txO + txL; i++) {
      const off = I(txO + 4 + i * 4);
      const t = off >= 0 ? decodeMiptex(u8, txO + off, txO + txL) : null;
      texs.push(t ?? { name: '', width: 64, height: 64, image: null });
    }
  }
  const wadList = (world?.get('wad') ?? '').split(';').map((s) => s.trim().replace(/\\/g, '/').split('/').pop()!.toLowerCase()).filter((s) => s.endsWith('.wad'));
  const wads: Array<{ name: string; wad: Wad }> = [], lostWads: string[] = [];
  const needWad = texs.some((t) => t.name && !t.image && !TOOL_TEX.test(texKey(t.name)));
  if (needWad) {
    for (const w of wadList) {
      const data = await readGame(w);
      const wad = data ? readWad(data) : null;
      if (wad) wads.push({ name: w, wad }); else lostWads.push(w);
    }
  }
  let fromWad = 0;
  const lostTex = new Set<string>();
  for (const t of texs) {
    if (t.image || !t.name || TOOL_TEX.test(texKey(t.name))) continue;
    for (const { wad } of wads) { const img = wad.get(t.name); if (img) { t.image = img; fromWad++; break; } }
    if (!t.image) lostTex.add(t.name);
  }

  // ---------- faces ----------
  interface Face { plane: number; side: number; firstEdge: number; numEdges: number; texinfo: number; style0: number; lightofs: number }
  const face = (i: number): Face => {
    const o = fO + i * 20;
    return { plane: U16(o), side: U16(o + 2), firstEdge: I(o + 4), numEdges: U16(o + 8), texinfo: U16(o + 10), style0: u8[o + 12]!, lightofs: I(o + 16) };
  };
  const edgeVert = (se: number) => { const e = I(seO + se * 4), a = Math.abs(e); return U16(eO + a * 4 + (e < 0 ? 2 : 0)); };
  const vtx = (v: number) => [F(vO + v * 12), F(vO + v * 12 + 4), F(vO + v * 12 + 8)];
  const tdot = (ti: number, k: number, p: number[]) => F(ti + k * 16) * p[0]! + F(ti + k * 16 + 4) * p[1]! + F(ti + k * 16 + 8) * p[2]! + F(ti + k * 16 + 12);

  // ---------- lightmap: 16-unit luxels, RGB, shelf packing into an atlas ----------
  const lmW = 1024;
  const lmOf = new Map<number, { x: number; y: number; w: number; h: number; bs: number; bt: number }>();
  const lmList: Array<{ f: number; w: number; h: number }> = [];
  for (let i = 0; i < nFaces; i++) {
    const f = face(i);
    if (!lL || f.lightofs < 0 || f.style0 === 255 || f.texinfo >= nTexinfo || I(tiO + f.texinfo * 40 + 36) & TEX_SPECIAL) continue;
    const ti = tiO + f.texinfo * 40;
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (let k = 0; k < f.numEdges; k++) {
      const p = vtx(edgeVert(f.firstEdge + k)), s = tdot(ti, 0, p), t = tdot(ti, 1, p);
      s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
    }
    const bs = Math.floor(s0 / 16), bt = Math.floor(t0 / 16), w = Math.ceil(s1 / 16) - bs + 1, h = Math.ceil(t1 / 16) - bt + 1;
    if (w < 1 || h < 1 || w > 256 || h > 256 || f.lightofs + w * h * 3 > lL) continue;
    lmOf.set(i, { x: 0, y: 0, w, h, bs, bt });
    lmList.push({ f: i, w, h });
  }
  lmList.sort((a, b) => b.h - a.h);
  let shelfX = 4, shelfY = 0, shelfH = 4;
  for (const r of lmList) {
    if (shelfX + r.w + 2 > lmW) { shelfX = 0; shelfY += shelfH + 2; shelfH = 0; }
    const e = lmOf.get(r.f)!;
    e.x = shelfX + 1; e.y = shelfY + 1;
    shelfX += r.w + 2; shelfH = Math.max(shelfH, r.h);
  }
  const lmH = lmList.length ? 1 << Math.ceil(Math.log2(shelfY + shelfH + 2)) : 0;
  let lightmap: Uint8Array | null = null;
  if (lmH && lmH <= 8192) {
    lightmap = new Uint8Array(lmW * lmH * 3);
    // texel (0..3, 0..3): "unlit" for faces without a lightmap (water, fullbright brush entities) — brightness ×1
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) lightmap.fill(128, (y * lmW + x) * 3, (y * lmW + x) * 3 + 3);
    for (const r of lmList) {
      const e = lmOf.get(r.f)!, src = lO + face(r.f).lightofs;
      for (let y = -1; y <= e.h; y++)
        for (let x = -1; x <= e.w; x++) {
          const sx = Math.min(e.w - 1, Math.max(0, x)), sy = Math.min(e.h - 1, Math.max(0, y)), so = src + (sy * e.w + sx) * 3, o = ((e.y + y) * lmW + e.x + x) * 3;
          // the stored value is linear light where 255 is very bright; the game shows it with gamma — half brightness here (the shader multiplies by 2)
          for (let k = 0; k < 3; k++) lightmap[o + k] = Math.round(Math.pow(u8[so + k]! / 255, 1 / 1.6) * 127.5);
        }
    }
  } else lmOf.clear();
  const unlitUV = [1.5 / lmW, 1.5 / (lmH || 1)];

  // ---------- brush models: world (0) and brush entities ----------
  interface Draw { ent: Ent | null; off: number[]; alpha: number; hidden: boolean; alphaTest: boolean }
  const draws = new Map<number, Draw>();
  draws.set(0, { ent: world ?? null, off: [0, 0, 0], alpha: 1, hidden: false, alphaTest: false });
  let invisibleEnts = 0;
  for (const e of ents) {
    const m = /^\*(\d+)$/.exec(e.get('model') ?? '');
    if (!m) continue;
    const cls = e.get('classname') ?? '';
    if (HIDDEN_CLASS.test(cls)) continue;
    // render modes: 0 normal, 1 color, 2 texture, 3 glow, 4 solid (alpha test), 5 additive; renderamt 0..255
    const mode = +(e.get('rendermode') ?? 0) || 0, amt = e.has('renderamt') ? +(e.get('renderamt') ?? 255) : 255;
    const translucent = mode === 2 || mode === 3 || mode === 5;
    const hidden = translucent && amt <= 0;
    if (hidden) invisibleEnts++;
    draws.set(+m[1]!, { ent: e, off: vec(e.get('origin')), alpha: translucent ? Math.max(0.15, Math.min(1, amt / 255)) : 1, hidden, alphaTest: mode === 4 });
  }

  const batches = new Map<string, Batch>();
  let faceCount = 0, skipped = 0;
  const done = new Set<number>();
  for (const [mi, d] of draws) {
    if (mi >= nModels) continue;
    const first = I(mO + mi * 64 + 56), num = I(mO + mi * 64 + 60);
    for (let fi = first; fi < first + num && fi < nFaces; fi++) {
      if (done.has(fi)) continue;
      done.add(fi);
      const f = face(fi);
      if (f.texinfo >= nTexinfo || f.numEdges < 3) { skipped++; continue; }
      const ti = tiO + f.texinfo * 40, tex = texs[I(ti + 32)];
      if (!tex || !tex.name || TOOL_TEX.test(texKey(tex.name))) { skipped++; continue; }
      const key = `${texKey(tex.name)}|${d.alpha}|${d.alphaTest ? 1 : 0}|${d.hidden ? 1 : 0}`;
      let b = batches.get(key);
      if (!b) { b = { pos: [], nor: [], uv: [], uv2: [], idx: [], alpha: d.alpha }; batches.set(key, b); }
      const pn = [F(pO + f.plane * 20), F(pO + f.plane * 20 + 4), F(pO + f.plane * 20 + 8)];
      if (f.side) { pn[0] = -pn[0]!; pn[1] = -pn[1]!; pn[2] = -pn[2]!; }
      const lm = lmOf.get(fi), base = b.pos.length / 3, n = f.numEdges;
      for (let k = 0; k < n; k++) {
        const p = vtx(edgeVert(f.firstEdge + k)), s = tdot(ti, 0, p), t = tdot(ti, 1, p);
        b.pos.push(p[0]! + d.off[0]!, p[1]! + d.off[1]!, p[2]! + d.off[2]!);
        b.nor.push(pn[0]!, pn[1]!, pn[2]!);
        b.uv.push(s / tex.width, t / tex.height);
        if (lm) b.uv2.push((lm.x + s / 16 - lm.bs + 0.5) / lmW, (lm.y + t / 16 - lm.bt + 0.5) / lmH);
        else b.uv2.push(unlitUV[0]!, unlitUV[1]!);
      }
      // the face winding is clockwise: a reversed fan
      for (let k = 1; k + 1 < n; k++) b.idx.push(base, base + k + 1, base + k);
      faceCount++;
    }
  }

  const meshes: Mesh[] = [];
  const texByKey = new Map(texs.map((t) => [texKey(t.name), t]));
  let tris = 0, water = 0;
  for (const [key, b] of batches) {
    if (!b.idx.length) continue;
    const [name, , at, hid] = key.split('|') as [string, string, string, string];
    const t = texByKey.get(name)!, nv = b.pos.length / 3;
    const liquid = name.startsWith('!') || name.startsWith('*');
    if (liquid) water++;
    // water: translucent, as with the game's default r_wateralpha-less look a bit see-through
    const alpha = liquid ? Math.min(b.alpha, 0.75) : b.alpha;
    meshes.push({
      name: `карта · ${t.name}${b.alpha < 1 ? ` (прозрачность ${Math.round(b.alpha * 100)}%)` : ''}`, texture: t.name, ...(t.image ? { image: t.image } : {}),
      vertexCount: nv, pos: Float32Array.from(b.pos), nor: Float32Array.from(b.nor), uv: Float32Array.from(b.uv),
      ...(lightmap ? { uv2: Float32Array.from(b.uv2) } : {}),
      ...(alpha < 1 ? { vertexAlpha: new Float32Array(nv).fill(alpha) } : {}),
      ...(t.name.startsWith('{') || at === '1' ? { alphaTest: true } : {}),
      ...(hid === '1' ? { defaultHidden: true } : {}),
      bone: new Float32Array(0), weight: new Float32Array(0), indices: nv > 65535 ? Uint32Array.from(b.idx) : Uint16Array.from(b.idx), skinned: false,
    } as Mesh);
    tris += b.idx.length / 3;
  }
  info.push(`GoldSrc BSP v30: ${main.name} — граней ${faceCount.toLocaleString('ru')}, текстур ${meshes.length}, треугольников ${Math.round(tris).toLocaleString('ru')} (служебных граней пропущено ${skipped})`);
  info.push(`Текстуры: в карте ${texs.filter((t) => t.image).length - fromWad}, из WAD ${fromWad}${wads.length ? ` (${wads.map((w) => w.name).join(', ')})` : ''}`);
  if (lostWads.length) info.push(`Не найдены WAD: ${lostWads.join(', ')} — откройте «Папку игры…» (папку Half-Life целиком)`);
  if (lostTex.size) info.push(`Не найдено текстур: ${lostTex.size} (${[...lostTex].slice(0, 5).join(', ')}${lostTex.size > 5 ? '…' : ''})`);
  if (water) info.push(`Вода и жидкости: ${water} мешей (полупрозрачные)`);
  if (invisibleEnts) info.push(`Невидимых браш-сущностей (renderamt 0): ${invisibleEnts} — скрыты, включаются в списке мешей`);
  if (lightmap) info.push(`Карта освещения: ${lmList.length} граней, атлас ${lmW}×${lmH}`);

  // ---------- studio models of point entities (cycler, hostages, decorations) ----------
  const B = new LevelBuilder();
  const protos = new Map<string, { pi: number; parts: Mesh[] } | null>(), missing = new Set<string>();
  let placed = 0, sprites = 0;
  const proto = async (path: string, skin: number): Promise<{ pi: number; parts: Mesh[] } | null> => {
    const key = `${path}#${skin}`;
    if (protos.has(key)) return protos.get(key)!;
    let pr: { pi: number; parts: Mesh[] } | null = null;
    try {
      const data = await readGame(path);
      if (data) {
        const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
        const tdata = new DataView(ab).getInt32(180, true) ? null : await readGame(path.replace(/\.mdl$/i, 't.mdl'));
        const tex = tdata ? (tdata.buffer.slice(tdata.byteOffset, tdata.byteOffset + tdata.byteLength) as ArrayBuffer) : null;
        const m = loadGoldsrc(ab, { tex });
        // the pose of the first frame of the first sequence (as the game shows a standing model)
        const sk = m.skeleton as NodeSkeleton | null;
        sk?.pose(m.motions[0] ?? null, 0, false);
        const parts = m.meshes.map((p): Mesh => {
          if (!p.skinned || !sk) return p;
          const n = p.vertexCount, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
          for (let v = 0; v < n; v++) {
            const M = sk.skinV[p.bone[v * 4]!]!, x = p.pos[v * 3]!, y = p.pos[v * 3 + 1]!, z = p.pos[v * 3 + 2]!, a = p.nor[v * 3]!, bb = p.nor[v * 3 + 1]!, c = p.nor[v * 3 + 2]!;
            pos[v * 3] = M[0]! * x + M[4]! * y + M[8]! * z + M[12]!; pos[v * 3 + 1] = M[1]! * x + M[5]! * y + M[9]! * z + M[13]!; pos[v * 3 + 2] = M[2]! * x + M[6]! * y + M[10]! * z + M[14]!;
            nor[v * 3] = M[0]! * a + M[4]! * bb + M[8]! * c; nor[v * 3 + 1] = M[1]! * a + M[5]! * bb + M[9]! * c; nor[v * 3 + 2] = M[2]! * a + M[6]! * bb + M[10]! * c;
          }
          return { ...p, pos, nor, skinned: false, bone: new Float32Array(0), weight: new Float32Array(0),
            ...(lightmap ? { uv2: new Float32Array(n * 2).map((_, k) => unlitUV[k & 1]!) } : {}) };
        });
        if (parts.length) pr = { pi: B.proto(key, parts, 'prop', (q) => `модель · ${path.split('/').pop()} · ${q.texture}`), parts };
      }
      if (!pr) missing.add(path);
    } catch { missing.add(path); }
    protos.set(key, pr);
    return pr;
  };
  // sprites: grass and decorations (texture and solid render modes) as two crossed quads; glows and additive flares are skipped
  const sprProtos = new Map<string, { pi: number; parts: Mesh[] } | null>();
  let glows = 0;
  const sprite = async (path: string, scale: number): Promise<{ pi: number; parts: Mesh[] } | null> => {
    const key = `${path}#${scale}`;
    if (sprProtos.has(key)) return sprProtos.get(key)!;
    let pr: { pi: number; parts: Mesh[] } | null = null;
    const data = await readGame(path), sp = data ? readSprite(data) : null;
    if (sp) {
      const x0 = sp.originX * scale, x1 = (sp.originX + sp.width) * scale, z1 = sp.originY * scale, z0 = (sp.originY - sp.height) * scale;
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
      for (const [ax, ay] of [[1, 0], [0, 1]] as const) {
        const b = pos.length / 3;
        for (const [u, v] of [[0, 1], [1, 1], [1, 0], [0, 0]] as const) {
          const h = u ? x1 : x0;
          pos.push(h * ax, h * ay, v ? z0 : z1); nor.push(-ay, ax, 0); uv.push(u, v);
        }
        // both sides
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2);
      }
      const name = path.split('/').pop()!;
      const part: Mesh = { name: `спрайт · ${name}`, texture: path, image: sp.image, vertexCount: 8, pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv),
        ...(lightmap ? { uv2: new Float32Array(16).map((_, k) => unlitUV[k & 1]!) } : {}),
        bone: new Float32Array(0), weight: new Float32Array(0), indices: Uint16Array.from(idx), skinned: false, alphaTest: true };
      pr = { pi: B.proto(key, [part], 'sprite', () => `спрайт · ${name}`), parts: [part] };
    } else missing.add(path);
    sprProtos.set(key, pr);
    return pr;
  };
  for (const e of ents) {
    const cls = e.get('classname') ?? '';
    let mdl = (e.get('model') ?? '').toLowerCase().replace(/\\/g, '/');
    if (!mdl && cls === 'hostage_entity') mdl = 'models/scientist.mdl';
    if (/\.spr$/.test(mdl)) {
      const mode = +(e.get('rendermode') ?? 0) || 0;
      if (mode === 3 || mode === 5 || cls === 'env_glow') { glows++; continue; }
      const pr = await sprite(mdl, +(e.get('scale') ?? 1) || 1);
      if (!pr) continue;
      const yaw = vec(e.get('angles') ?? `0 ${e.get('angle') ?? 0} 0`)[1]!;
      B.place(pr.pi, pr.parts, angleMatrix([0, yaw, 0], vec(e.get('origin'))), e.get('targetname') || mdl.split('/').pop()!, cls || 'sprite');
      sprites++;
      continue;
    }
    if (!/\.mdl$/.test(mdl) || /^(info_|light)/.test(cls)) continue;
    const pr = await proto(mdl, +(e.get('skin') ?? 0) || 0);
    if (!pr) continue;
    B.place(pr.pi, pr.parts, angleMatrix(vec(e.get('angles') ?? `0 ${e.get('angle') ?? 0} 0`), vec(e.get('origin'))), e.get('targetname') || mdl.split('/').pop()!, cls || 'entity');
    placed++;
  }
  const props = B.build();
  if (placed) info.push(`Модели сущностей: ${placed} (разных ${[...protos.values()].filter(Boolean).length})`);
  if (missing.size) info.push(`Не найдено моделей: ${missing.size} (${[...missing].slice(0, 4).join(', ')}${missing.size > 4 ? '…' : ''})`);
  if (sprites || glows) info.push(`Спрайты (.spr): ${sprites} — крестом из двух плоскостей (в игре повёрнуты к камере)${glows ? `; свечений и вспышек пропущено ${glows}` : ''}`);

  // ---------- 2D sky: gfx/env/<skyname>{ft,rt,bk,lf,up,dn}.tga as a cube around the map, hidden by default ----------
  const all = [...meshes, ...props];
  const skyName = (world?.get('skyname') ?? '').toLowerCase();
  let sky = 0;
  if (skyName && all.length) {
    const ab = boundsOf(all), c = [0, 1, 2].map((k) => (ab.min[k]! + ab.max[k]!) / 2);
    const s = 1.5 * Math.hypot(ab.max[0]! - c[0]!, ab.max[1]! - c[1]!, ab.max[2]! - c[2]!) || 1000;
    const sides: Array<[string, number[], number[]]> = [['ft', [1, 0, 0], [0, -1, 0]], ['rt', [0, -1, 0], [-1, 0, 0]], ['bk', [-1, 0, 0], [0, 1, 0]], ['lf', [0, 1, 0], [1, 0, 0]]];
    const quads: Array<[string, (u: number, v: number) => number[], number[]]> = sides.map(([n, D, R]) => [n, (u: number, v: number) => [0, 1, 2].map((k) => c[k]! + s * (D[k]! + R[k]! * (2 * u - 1) + [0, 0, 1][k]! * (1 - 2 * v))), D]);
    quads.push(['up', (u, v) => [c[0]! + s * (2 * v - 1), c[1]! + s * (1 - 2 * u), c[2]! + s], [0, 0, 1]]);
    quads.push(['dn', (u, v) => [c[0]! + s * (1 - 2 * v), c[1]! + s * (1 - 2 * u), c[2]! - s], [0, 0, -1]]);
    for (const [n, P, D] of quads) {
      const data = await readGame(`gfx/env/${skyName}${n}.tga`);
      if (!data) continue;
      let image: DecodedImage | null = null;
      try { image = decodeTGA(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer); } catch { image = null; }
      if (!image) continue;
      const uv = [0, 0, 1, 0, 1, 1, 0, 1], pos = new Float32Array(12);
      for (let i = 0; i < 4; i++) pos.set(P(uv[i * 2]!, uv[i * 2 + 1]!), i * 3);
      all.push({ name: `небо · ${skyName}${n}`, texture: `gfx/env/${skyName}${n}`, image, vertexCount: 4, pos, nor: new Float32Array(12).map((_, i) => -D[i % 3]!), uv: Float32Array.from(uv),
        ...(lightmap ? { uv2: new Float32Array(8).map((_, k) => unlitUV[k & 1]!) } : {}),
        bone: new Float32Array(0), weight: new Float32Array(0), indices: Uint16Array.from([0, 2, 1, 0, 3, 2]), skinned: false, defaultHidden: true });
      sky++;
    }
    info.push(sky ? `Небо: ${skyName} — куб «небо · …» вокруг карты, по умолчанию скрыт (закрывает вид снаружи)` : `Небо: ${skyName} (gfx/env/${skyName}*.tga не найдены)`);
  }
  if (!all.length) throw new Error(`${main.name}: нет видимой геометрии`);
  const solid = all.filter((m) => !m.name.startsWith('небо'));
  return { meshes: all, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(solid.length ? solid : all), flipZ: false, defaultZUp: true, cameraYaw: 0, info,
    ...(lightmap ? { lightmap: { width: lmW, height: lmH, data: lightmap, rgb: true, scale: 2 } } : {}) };
}
