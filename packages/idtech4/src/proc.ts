// id Tech 4 level geometry: .proc files (Doom 3 "mapProcFile003", Quake 4 "PROC \"4\""), the output of dmap.
// Area models "_areaN" are world geometry; other models (func_static, doors, lights' flares) are entity models in
// their own space, placed by the matching entity of the .map file next to it ("origin", "rotation" 3×3).
// Surfaces: material name, vertices (x y z s t nx ny nz), indices. Textures come from the .mtr materials.
import { boundsOf } from '@gmvjs/core/geometry';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Mesh, Model, VFile } from '@gmvjs/core/types';
import { classifyMtr, type MtrClass } from './mtr';

/** Tokens: quoted strings, numbers / words, single-char punctuation; comments skipped. */
export function* tokens(text: string): Generator<string> {
  const re = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"([^"]*)"|([{}()])|([^\s{}()"]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) yield '"' + m[1];
    else if (m[2]) yield m[2];
    else if (m[3]) yield m[3];
  }
}

export interface ProcSurface { material: string; pos: Float32Array; uv: Float32Array; nor: Float32Array; idx: Uint32Array }
export interface ProcModel { name: string; surfaces: ProcSurface[] }

/** Parse the models of a .proc (portals, nodes and shadow models are skipped). */
export function parseProc(text: string): { version: string; models: ProcModel[] } {
  const it = tokens(text);
  const next = () => { const r = it.next(); return r.done ? null : r.value; };
  const version = next() ?? '';
  if (version !== 'mapProcFile003' && version !== 'PROC') throw new Error('Не .proc (нет mapProcFile003 / PROC)');
  const models: ProcModel[] = [];
  const skipBlock = () => { let d = 1; for (let t = next(); t !== null; t = next()) { if (t === '{') d++; else if (t === '}' && --d === 0) return; } };
  for (let t = next(); t !== null; t = next()) {
    if (t === 'model') {
      if (next() !== '{') break;
      const name = (next() ?? '').replace(/^"/, ''), nSurf = +(next() ?? 0);
      if (version === 'PROC') next(); // Quake 4: sky index
      const surfaces: ProcSurface[] = [];
      for (let s = 0; s < nSurf; s++) {
        if (next() !== '{') break;
        const material = (next() ?? '').replace(/^"/, ''), nv = +(next() ?? 0), ni = +(next() ?? 0);
        const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
        for (let v = 0; v < nv; v++) {
          // ( x y z s t nx ny nz [r g b a] ) — Quake 4 adds vertex colours on some surfaces
          let t2 = next();
          while (t2 !== null && t2 !== '(') t2 = next();
          const a: number[] = [];
          for (t2 = next(); t2 !== null && t2 !== ')'; t2 = next()) a.push(+t2);
          pos[v * 3] = a[0] ?? 0; pos[v * 3 + 1] = a[1] ?? 0; pos[v * 3 + 2] = a[2] ?? 0;
          uv[v * 2] = a[3] ?? 0; uv[v * 2 + 1] = a[4] ?? 0;
          nor[v * 3] = a[5] ?? 0; nor[v * 3 + 1] = a[6] ?? 0; nor[v * 3 + 2] = a[7] ?? 1;
        }
        for (let i = 0; i < ni; i++) idx[i] = +(next() ?? 0);
        next(); // }
        surfaces.push({ material: material.toLowerCase(), pos, uv, nor, idx });
      }
      next(); // }
      models.push({ name, surfaces });
    } else if (t === 'shadowModel' || t === 'interAreaPortals' || t === 'nodes') {
      if (next() === '{') skipBlock();
    }
  }
  return { version, models };
}

/** Entities of a Doom 3 / Quake 4 .map: key/value pairs of each top-level block (brushes and patches skipped). */
export function parseMapEntities(text: string): Array<Map<string, string>> {
  const out: Array<Map<string, string>> = [];
  let depth = 0, cur: Map<string, string> | null = null, key: string | null = null;
  for (const t of tokens(text)) {
    if (t === '{') { depth++; if (depth === 1) { cur = new Map(); key = null; } continue; }
    if (t === '}') { depth--; if (depth === 0 && cur) { out.push(cur); cur = null; } continue; }
    if (depth !== 1 || !cur || !t.startsWith('"')) continue;
    if (key === null) key = t.slice(1).toLowerCase();
    else { if (!cur.has(key)) cur.set(key, t.slice(1)); key = null; }
  }
  return out;
}

/** Materials that are not drawn as they are (light volumes, flares, portals, collision). */
const HIDE = /^textures\/(common|editor|skies)\/|^textures\/flares\/|^textures\/smf\/|\/(nodraw|caulk|clip|trigger)$|\/(stars?|skies|sky)(\/|_)/;

let classes: Map<string, MtrClass> = new Map();
const surfMesh = (s: ProcSurface, label: string): Mesh => {
  const c = classes.get(s.material);
  const n = s.pos.length / 3, idx = new Uint32Array(s.idx.length);
  // id Tech 4 triangles are clockwise from the front: reverse
  for (let i = 0; i < s.idx.length; i += 3) { idx[i] = s.idx[i]!; idx[i + 1] = s.idx[i + 2]!; idx[i + 2] = s.idx[i + 1]!; }
  return { name: `${label} · ${s.material.replace(/^textures\//, '')}`, texture: s.material, material: s.material, vertexCount: n, pos: s.pos, nor: s.nor, uv: s.uv,
    bone: new Float32Array(0), weight: new Float32Array(0), indices: n > 65535 ? idx : Uint16Array.from(idx), skinned: false,
    ...(HIDE.test(s.material) || c?.hide ? { defaultHidden: true } : {}), ...(c?.alpha ? { alphaTest: true } : {}) };
};

/** Merge surfaces with the same material. */
function merge(parts: Mesh[]): Mesh[] {
  const by = new Map<string, Mesh[]>();
  for (const p of parts) { const k = `${p.texture}|${p.defaultHidden ? 1 : 0}|${p.alphaTest ? 1 : 0}`; (by.get(k) ?? by.set(k, []).get(k)!).push(p); }
  const out: Mesh[] = [];
  for (const list of by.values()) {
    if (list.length === 1) { out.push(list[0]!); continue; }
    const nv = list.reduce((s, p) => s + p.vertexCount, 0), ni = list.reduce((s, p) => s + p.indices.length, 0);
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
    let v = 0, i = 0;
    for (const p of list) {
      pos.set(p.pos, v * 3); nor.set(p.nor, v * 3); uv.set(p.uv, v * 2);
      for (let k = 0; k < p.indices.length; k++) idx[i + k] = p.indices[k]! + v;
      v += p.vertexCount; i += p.indices.length;
    }
    out.push({ ...list[0]!, name: list[0]!.name.replace(/^[^·]*·/, 'карта ·'), vertexCount: nv, pos, nor, uv, indices: nv > 65535 ? idx : Uint16Array.from(idx) });
  }
  return out;
}

export async function loadProc(main: VFile, ctx: LoadContext): Promise<Model> {
  const text = new TextDecoder('latin1').decode(await main.arrayBuffer());
  const { version, models } = parseProc(text);
  // material classes from the .mtr files of the open archives
  classes = new Map();
  for (const a of ctx.archives)
    for (const e of a.entries)
      if (e.path.startsWith('materials/') && e.path.endsWith('.mtr')) { try { classifyMtr(new TextDecoder('latin1').decode(await a.read(e)), classes); } catch { /* skip */ } }
  const areas = models.filter((m) => /^_area\d+$/i.test(m.name));
  const info: string[] = [];
  const meshes = merge(areas.flatMap((a) => a.surfaces.map((s) => surfMesh(s, a.name))));
  // entity models placed by the .map entities
  const mapPath = (main.path ?? main.name).replace(/\.proc$/i, '.map').toLowerCase();
  const mapData = await ctx.readPath(mapPath) ?? (main.path ? null : await ctx.sibling(main.name.replace(/\.proc$/i, '.map')).then((b) => (b ? new Uint8Array(b) : null)));
  const ents = mapData ? parseMapEntities(new TextDecoder('latin1').decode(mapData)) : [];
  const byModel = new Map<string, Array<Map<string, string>>>();
  for (const e of ents) { const m = (e.get('model') ?? e.get('name') ?? '').toLowerCase(); if (m) (byModel.get(m) ?? byModel.set(m, []).get(m)!).push(e); }
  const B = new LevelBuilder();
  let placed = 0, unplaced = 0;
  for (const m of models) {
    if (/^_area\d+$/i.test(m.name) || !m.surfaces.length) continue;
    const list = byModel.get(m.name.toLowerCase()) ?? [];
    if (!list.length) { unplaced++; continue; }
    const hiddenModel = /^light_|^speaker_|^trigger_/i.test(m.name);
    const parts = m.surfaces.map((s) => surfMesh(s, m.name)).map((p) => (hiddenModel ? { ...p, defaultHidden: true } : p));
    const vis = parts.filter((p) => !p.defaultHidden), hid = parts.filter((p) => p.defaultHidden);
    const protos = [vis, hid].filter((x) => x.length).map((x) => ({ pi: B.proto(m.name + (x === hid ? '#fx' : ''), x, x === hid ? 'entity-fx' : 'entity', (q) => `модель · ${q.texture.replace(/^textures\//, '')}`, x === hid), parts: x }));
    for (const e of list) {
      const o = (e.get('origin') ?? '0 0 0').split(/\s+/).map(Number), r = (e.get('rotation') ?? '1 0 0 0 1 0 0 0 1').split(/\s+/).map(Number);
      // "rotation" is a row-major 3×3 whose rows are the axes
      const M = [r[0]!, r[1]!, r[2]!, 0, r[3]!, r[4]!, r[5]!, 0, r[6]!, r[7]!, r[8]!, 0, o[0] || 0, o[1] || 0, o[2] || 0, 1];
      for (const p of protos) B.place(p.pi, p.parts, M, e.get('name') ?? m.name, e.get('classname') ?? 'entity');
      placed++;
    }
  }
  const props = B.build();
  info.push(`id Tech 4 .proc (${version === 'PROC' ? 'Quake 4' : 'Doom 3'}): ${main.name} — областей ${areas.length}, мешей ${meshes.length}, треугольников ${Math.round(meshes.reduce((s, m) => s + m.indices.length / 3, 0)).toLocaleString('ru')}`);
  if (mapData) info.push(`Модели сущностей из .map: размещено ${placed}${unplaced ? `, без сущности ${unplaced}` : ''}`);
  else info.push(`${mapPath} не найден — модели сущностей (двери, func_static) не размещены`);
  info.push('Освещение в id Tech 4 динамическое — показано без него; текстуры — из материалов .mtr');
  const all = [...meshes, ...props];
  if (!all.length) throw new Error(`${main.name}: нет геометрии`);
  const solid = all.filter((m) => !m.defaultHidden);
  return { meshes: all, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(solid.length ? solid : all), flipZ: false, defaultZUp: true, cameraYaw: 0, info };
}
