// id Tech 4 level geometry: .proc files (Doom 3 "mapProcFile003", Quake 4 "PROC \"4\""), the output of dmap.
// Area models "_areaN" are world geometry; other models (func_static, doors, lights' flares) are entity models in
// their own space, placed by the matching entity of the .map file next to it ("origin", "rotation" 3×3).
// Surfaces: material name, vertices (x y z s t nx ny nz), indices. Textures come from the .mtr materials.
import { boundsOf } from '@gmvjs/core/geometry';
import { LevelBuilder } from '@gmvjs/core/levelbuilder';
import type { LoadContext } from '@gmvjs/core/plugin';
import type { Mesh, Model, VFile } from '@gmvjs/core/types';
import { classifyMtr, type MtrClass } from './mtr';
import { isBrm, parseBproc, parseBrm } from './brm';
import { parseLwo } from './lwo';
import { parseAse } from './ase';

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
  return buildProcLevel(main, ctx, models, version === 'PROC' ? 'Quake 4' : 'Doom 3');
}

/** DOOM 3 BFG: generated/maps/<map>.bproc; the .map next to the original path (maps/<map>.map). */
export async function loadBproc(main: VFile, ctx: LoadContext): Promise<Model> {
  const { models } = parseBproc(new Uint8Array(await main.arrayBuffer()));
  return buildProcLevel(main, ctx, models, 'DOOM 3 BFG');
}

/** entityDef name -> "model" (following "inherit") from def/*.def of the open archives. */
export function parseDefModels(text: string, defs: Map<string, { model?: string; inherit?: string }> = new Map()) {
  let depth = 0, name: string | null = null, cur: { model?: string; inherit?: string } | null = null, key: string | null = null, prev = '', prev2 = '';
  for (const t of tokens(text)) {
    if (t === '{') {
      depth++;
      if (depth === 1) { cur = prev2.toLowerCase() === 'entitydef' ? {} : null; name = cur ? prev.replace(/^"/, '').toLowerCase() : null; key = null; }
      continue;
    }
    if (t === '}') { depth--; if (depth === 0 && cur && name && !defs.has(name)) defs.set(name, cur); if (depth === 0) cur = null; continue; }
    if (depth === 0) { prev2 = prev; prev = t; continue; }
    if (depth !== 1 || !cur || !t.startsWith('"')) continue;
    if (key === null) key = t.slice(1).toLowerCase();
    else { const v = t.slice(1); if (key === 'model' && cur.model === undefined) cur.model = v; else if (key === 'inherit' && cur.inherit === undefined) cur.inherit = v.toLowerCase(); key = null; }
  }
  return defs;
}
const defModel = (defs: Map<string, { model?: string; inherit?: string }>, cls: string): string | undefined => {
  for (let c: string | undefined = cls.toLowerCase(), n = 0; c && n < 16; n++) { const d = defs.get(c); if (!d) return undefined; if (d.model) return d.model; c = d.inherit; }
  return undefined;
};

/** Entity matrix: "rotation" (rows are the axes) or "angle" (yaw, degrees) + "origin". */
export function entityMatrix(e: Map<string, string>): number[] {
  const o = (e.get('origin') ?? '0 0 0').split(/\s+/).map(Number);
  let r = (e.get('rotation') ?? '').split(/\s+/).map(Number);
  if (r.length !== 9 || r.some((x) => !Number.isFinite(x))) {
    const a = ((+(e.get('angle') ?? 0) || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    r = [c, s, 0, -s, c, 0, 0, 0, 1];
  }
  return [r[0]!, r[1]!, r[2]!, 0, r[3]!, r[4]!, r[5]!, 0, r[6]!, r[7]!, r[8]!, 0, o[0] || 0, o[1] || 0, o[2] || 0, 1];
}

const STATIC_MODEL = /\.(lwo|ase)$/i;

/** A static model file: the BFG binary (generated/rendermodels/*.blwo|.base), else the .lwo / .ase itself. */
export async function readStaticModel(ctx: LoadContext, path: string): Promise<ProcModel | null> {
  const p = path.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  const gen = await ctx.readPath('generated/rendermodels/' + p.replace(/\.lwo$/, '.blwo').replace(/\.ase$/, '.base'));
  if (gen && isBrm(gen)) return parseBrm(gen);
  const src = await ctx.readPath(p);
  if (!src) return null;
  return p.endsWith('.lwo') ? parseLwo(src) : parseAse(new TextDecoder('latin1').decode(src));
}

async function buildProcLevel(main: VFile, ctx: LoadContext, models: ProcModel[], game: string): Promise<Model> {
  const latin1 = (u8: Uint8Array) => new TextDecoder('latin1').decode(u8);
  // material classes from the .mtr files of the open archives
  classes = new Map();
  const defs = new Map<string, { model?: string; inherit?: string }>();
  for (const a of ctx.archives)
    for (const e of a.entries) {
      if (e.path.startsWith('materials/') && e.path.endsWith('.mtr')) { try { classifyMtr(latin1(await a.read(e)), classes); } catch { /* skip */ } }
      else if (e.path.startsWith('def/') && e.path.endsWith('.def')) { try { parseDefModels(latin1(await a.read(e)), defs); } catch { /* skip */ } }
    }
  const areas = models.filter((m) => /^_area\d+$/i.test(m.name));
  const info: string[] = [];
  const meshes = merge(areas.flatMap((a) => a.surfaces.map((s) => surfMesh(s, a.name))));
  // entity models placed by the .map entities
  const mapPath = (main.path ?? main.name).toLowerCase().replace(/^generated\//, '').replace(/\.b?proc$/i, '.map');
  const mapData = await ctx.readPath(mapPath) ?? (main.path ? null : await ctx.sibling(main.name.replace(/\.b?proc$/i, '.map')).then((b) => (b ? new Uint8Array(b) : null)));
  const ents = mapData ? parseMapEntities(latin1(mapData)) : [];
  const procNames = new Set(models.map((m) => m.name.toLowerCase()));
  const byModel = new Map<string, Array<Map<string, string>>>(), byFile = new Map<string, Array<Map<string, string>>>();
  for (const e of ents) {
    const m = (e.get('model') ?? e.get('name') ?? '').toLowerCase();
    if (m && procNames.has(m)) { (byModel.get(m) ?? byModel.set(m, []).get(m)!).push(e); continue; }
    const f = (e.get('model') && STATIC_MODEL.test(e.get('model')!) ? e.get('model') : e.has('model') ? undefined : defModel(defs, e.get('classname') ?? ''))?.toLowerCase().replace(/\\/g, '/');
    if (f && STATIC_MODEL.test(f)) (byFile.get(f) ?? byFile.set(f, []).get(f)!).push(e);
  }
  const B = new LevelBuilder();
  let placed = 0, unplaced = 0, filePlaced = 0;
  const place = (name: string, surfaces: ProcSurface[], list: Array<Map<string, string>>) => {
    const hiddenModel = /^light_|^speaker_|^trigger_/i.test(name);
    const parts = surfaces.map((s) => surfMesh(s, name)).map((p) => (hiddenModel ? { ...p, defaultHidden: true } : p));
    const vis = parts.filter((p) => !p.defaultHidden), hid = parts.filter((p) => p.defaultHidden);
    const protos = [vis, hid].filter((x) => x.length).map((x) => ({ pi: B.proto(name + (x === hid ? '#fx' : ''), x, x === hid ? 'entity-fx' : 'entity', (q) => `модель · ${q.texture.replace(/^textures\//, '')}`, x === hid), parts: x }));
    for (const e of list) {
      const M = entityMatrix(e);
      for (const p of protos) B.place(p.pi, p.parts, M, e.get('name') ?? name, e.get('classname') ?? 'entity');
    }
  };
  for (const m of models) {
    if (/^_area\d+$/i.test(m.name) || !m.surfaces.length) continue;
    const list = byModel.get(m.name.toLowerCase()) ?? [];
    if (!list.length) { unplaced++; continue; }
    place(m.name, m.surfaces, list);
    placed += list.length;
  }
  const missing: string[] = [];
  for (const [f, list] of byFile) {
    let pm: ProcModel | null = null;
    try { pm = await readStaticModel(ctx, f); } catch (err) { missing.push(`${f}: ${(err as Error).message}`); continue; }
    if (!pm || !pm.surfaces.length) { missing.push(f); continue; }
    place(f.replace(/^.*\//, ''), pm.surfaces, list);
    filePlaced += list.length;
  }
  const props = B.build();
  info.push(`id Tech 4 (${game}): ${main.name} — областей ${areas.length}, мешей ${meshes.length}, треугольников ${Math.round(meshes.reduce((s, m) => s + m.indices.length / 3, 0)).toLocaleString('ru')}`);
  if (mapData) {
    info.push(`Модели сущностей из .map: размещено ${placed}${unplaced ? `, без сущности ${unplaced}` : ''}`);
    info.push(`Модели-файлы (.lwo / .ase): размещено ${filePlaced} (${byFile.size - missing.length} моделей)${missing.length ? `, не загружено ${missing.length}: ${missing.slice(0, 5).join('; ')}${missing.length > 5 ? '…' : ''}` : ''}`);
  } else info.push(`${mapPath} не найден — модели сущностей (двери, func_static, предметы) не размещены`);
  info.push('Освещение в id Tech 4 динамическое — показано без него; текстуры — из материалов .mtr');
  const all = [...meshes, ...props];
  if (!all.length) throw new Error(`${main.name}: нет геометрии`);
  const solid = all.filter((m) => !m.defaultHidden);
  return { meshes: all, instances: B.scene, skeleton: null, motions: [], bounds: boundsOf(solid.length ? solid : all), flipZ: false, defaultZUp: true, cameraYaw: 0, info };
}

/** A single static model (.blwo / .base of DOOM 3 BFG). */
export function loadStaticModel(pm: ProcModel, name: string, ctxClasses?: Map<string, MtrClass>): Model {
  if (ctxClasses) classes = ctxClasses;
  const meshes = merge(pm.surfaces.map((s) => surfMesh(s, name)));
  if (!meshes.length) throw new Error(`${name}: нет геометрии`);
  const solid = meshes.filter((m) => !m.defaultHidden);
  return { meshes, skeleton: null, motions: [], bounds: boundsOf(solid.length ? solid : meshes), flipZ: false, defaultZUp: true, cameraYaw: 0,
    info: [`id Tech 4 статическая модель: ${name} — мешей ${meshes.length}, треугольников ${Math.round(meshes.reduce((s, m) => s + m.indices.length / 3, 0))}`] };
}
